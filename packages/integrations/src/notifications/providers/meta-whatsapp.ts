import { ValidationError } from '@school360/shared';
import { whatsappConfigSchema } from '@school360/validation';
import type {
  ConfigValidationResult,
  NotificationBatchResult,
  NotificationExecutionContext,
  NotificationHealthCheckOptions,
  NotificationMessage,
  NotificationProvider,
  NotificationProviderHealth,
  NotificationSendResult,
  WhatsappConfigInput,
} from '../types';
import {
  DEFAULT_NOTIFICATION_TIMEOUT_MS,
  assertExternalProviderConfigured,
  assertTenantMessageMatch,
  cleanString,
  isPlainObject,
  mapHttpStatusToProviderError,
  normalizeNotificationPhone,
  nowIso,
  resolveExternalProviderConfig,
  resolveNotificationFetch,
  runWithConcurrency,
  safeParseJson,
  summarizeBatch,
  validateWithZodSchema,
} from '../utils';

function buildWhatsAppPublicConfig(
  raw: Record<string, unknown>,
  parsed?: WhatsappConfigInput,
): Record<string, unknown> {
  const phoneNumberId = parsed?.phone_number_id ?? cleanString(raw.phone_number_id);
  const businessAccountId =
    parsed?.business_account_id ?? cleanString(raw.business_account_id);
  return {
    ...(phoneNumberId ? { phone_number_id: phoneNumberId } : {}),
    ...(businessAccountId ? { business_account_id: businessAccountId } : {}),
  };
}

function buildMetaPayload(message: NotificationMessage, recipientE164: string): Record<string, unknown> {
  const toDigits = recipientE164.slice(1);
  const templateName = cleanString(message.templateName);

  if (templateName) {
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
      type: 'template',
      template: {
        name: templateName,
        language: { code: cleanString(message.templateLanguage) ?? 'en' },
        ...(message.templateComponents && message.templateComponents.length > 0
          ? { components: message.templateComponents }
          : {}),
      },
    };
  }

  const bodyText = cleanString(message.body);
  if (!bodyText) {
    throw new ValidationError('WhatsApp message body or templateName is required', [
      { field: 'body', reason: 'Provide non-empty body or templateName' },
    ]);
  }

  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toDigits,
    type: 'text',
    text: {
      preview_url: false,
      body: bodyText,
    },
  };
}

export class MetaWhatsAppProvider
  implements NotificationProvider<'whatsapp', 'meta_whatsapp', WhatsappConfigInput>
{
  readonly channel = 'whatsapp' as const;
  readonly providerKey = 'meta_whatsapp' as const;
  readonly displayName = 'Meta WhatsApp Cloud API';

  validateConfig(rawConfig: unknown): ConfigValidationResult<WhatsappConfigInput> {
    return validateWithZodSchema(
      rawConfig,
      this.providerKey,
      whatsappConfigSchema,
      ['access_token', 'phone_number_id'],
    );
  }

  async healthCheck(
    ctx: NotificationExecutionContext,
    _options?: NotificationHealthCheckOptions,
  ): Promise<NotificationProviderHealth> {
    const resolved = resolveExternalProviderConfig({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildWhatsAppPublicConfig,
    });

    return {
      type: 'notification',
      channel: this.channel,
      providerKey: this.providerKey,
      displayName: this.displayName,
      isEnabled: resolved.isEnabled,
      configured: resolved.ok,
      status: resolved.ok ? 'READY' : 'NOT_CONFIGURED',
      missingKeys: resolved.ok ? [] : resolved.missingKeys,
      checkedAt: nowIso(ctx),
      configPublic: resolved.configPublic,
      message: resolved.ok
        ? 'Meta WhatsApp provider is configured'
        : (resolved.errors[0]?.reason ?? 'Meta WhatsApp credentials are not configured'),
    };
  }

  async send(
    ctx: NotificationExecutionContext,
    message: NotificationMessage,
  ): Promise<NotificationSendResult> {
    const { config } = assertExternalProviderConfigured({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildWhatsAppPublicConfig,
    });

    assertTenantMessageMatch(ctx, message, this.channel);
    const recipient = normalizeNotificationPhone(message.to);
    const payload = buildMetaPayload(message, recipient);
    const fetchFn = resolveNotificationFetch(ctx);
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(config.phone_number_id)}/messages`;

    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(DEFAULT_NOTIFICATION_TIMEOUT_MS),
      });

      const data = await safeParseJson(response);
      if (!response.ok) {
        const mapped = mapHttpStatusToProviderError(response.status);
        const graphError = isPlainObject(data?.error) ? data.error : null;
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient,
          providerMessageId: null,
          errorCode: mapped.errorCode,
          errorMessage:
            cleanString(graphError?.message) ?? `Meta Graph API HTTP ${response.status}`,
          httpStatus: response.status,
          retryable: mapped.retryable,
          timestamp: nowIso(ctx),
        };
      }

      const firstMsg = Array.isArray(data?.messages) ? data.messages[0] : undefined;
      const msgId = isPlainObject(firstMsg) ? (cleanString(firstMsg.id) ?? null) : null;

      return {
        ok: true,
        status: 'sent',
        channel: this.channel,
        providerKey: this.providerKey,
        recipient,
        providerMessageId: msgId,
        httpStatus: response.status,
        retryable: false,
        timestamp: nowIso(ctx),
      };
    } catch (error) {
      return {
        ok: false,
        status: 'failed' as const,
        channel: this.channel,
        providerKey: this.providerKey,
        recipient,
        providerMessageId: null,
        errorCode: 'PROVIDER_NETWORK_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Meta WhatsApp request failed',
        retryable: true,
        timestamp: nowIso(ctx),
      };
    }
  }

  async sendBatch(
    ctx: NotificationExecutionContext,
    messages: readonly NotificationMessage[],
  ): Promise<NotificationBatchResult> {
    assertExternalProviderConfigured({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildWhatsAppPublicConfig,
    });

    const results = await runWithConcurrency(messages, 5, async (msg) => {
      try {
        return await this.send(ctx, msg);
      } catch (error) {
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient: msg.to,
          providerMessageId: null,
          errorCode: error instanceof ValidationError ? error.code : 'ERR_VALIDATION_FAILED',
          errorMessage: error instanceof Error ? error.message : 'Invalid WhatsApp message',
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
    });

    return summarizeBatch(this.channel, this.providerKey, results);
  }
}
