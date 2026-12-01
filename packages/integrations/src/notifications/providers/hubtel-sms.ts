import { ValidationError } from '@school360/shared';
import { hubtelSmsConfigSchema } from '@school360/validation';
import type {
  ConfigValidationResult,
  HubtelSmsConfigInput,
  NotificationBatchResult,
  NotificationExecutionContext,
  NotificationHealthCheckOptions,
  NotificationMessage,
  NotificationProvider,
  NotificationProviderHealth,
  NotificationSendResult,
} from '../types';
import {
  DEFAULT_NOTIFICATION_TIMEOUT_MS,
  assertExternalProviderConfigured,
  assertTenantMessageMatch,
  calculateSmsSegments,
  cleanString,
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

const HUBTEL_SMS_URL = 'https://smsc.hubtel.com/v1/messages/send';

function buildHubtelPublicConfig(
  raw: Record<string, unknown>,
  parsed?: HubtelSmsConfigInput,
): Record<string, unknown> {
  const senderId = parsed?.sender_id ?? cleanString(raw.sender_id);
  return senderId ? { sender_id: senderId } : {};
}

export class HubtelSmsProvider
  implements NotificationProvider<'sms', 'hubtel_sms', HubtelSmsConfigInput>
{
  readonly channel = 'sms' as const;
  readonly providerKey = 'hubtel_sms' as const;
  readonly displayName = 'Hubtel SMS';

  validateConfig(rawConfig: unknown): ConfigValidationResult<HubtelSmsConfigInput> {
    return validateWithZodSchema(
      rawConfig,
      this.providerKey,
      hubtelSmsConfigSchema,
      ['client_id', 'client_secret', 'sender_id'],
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
      buildPublicConfig: buildHubtelPublicConfig,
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
        ? 'Hubtel SMS provider is configured'
        : (resolved.errors[0]?.reason ?? 'Hubtel SMS credentials are not configured'),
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
      buildPublicConfig: buildHubtelPublicConfig,
    });

    assertTenantMessageMatch(ctx, message, this.channel);
    const recipient = normalizeNotificationPhone(message.to);
    const bodyText = cleanString(message.body);
    if (!bodyText) {
      throw new ValidationError('SMS body is required', [
        { field: 'body', reason: 'Message body cannot be empty' },
      ]);
    }

    const segmentsInfo = calculateSmsSegments(bodyText);
    const fetchFn = resolveNotificationFetch(ctx);
    const authHeader = `Basic ${Buffer.from(
      `${config.client_id}:${config.client_secret}`,
      'utf8',
    ).toString('base64')}`;

    try {
      const response = await fetchFn(HUBTEL_SMS_URL, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          From: config.sender_id,
          To: recipient.slice(1),
          Content: bodyText,
          ...(message.idempotencyKey ? { ClientReference: message.idempotencyKey } : {}),
        }),
        signal: AbortSignal.timeout(DEFAULT_NOTIFICATION_TIMEOUT_MS),
      });

      const data = await safeParseJson(response);
      if (!response.ok) {
        const mapped = mapHttpStatusToProviderError(response.status);
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient,
          providerMessageId: null,
          errorCode: mapped.errorCode,
          errorMessage: cleanString(data?.Message ?? data?.message) ?? `Hubtel HTTP ${response.status}`,
          httpStatus: response.status,
          retryable: mapped.retryable,
          metadata: segmentsInfo,
          timestamp: nowIso(ctx),
        };
      }

      const rawStatusCode =
        typeof data?.Status === 'number'
          ? data.Status
          : typeof data?.status === 'number'
            ? data.status
            : 0;
      if (rawStatusCode !== 0) {
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient,
          providerMessageId: cleanString(data?.MessageId ?? data?.messageId) ?? null,
          errorCode: 'PROVIDER_REJECTED',
          errorMessage:
            cleanString(data?.StatusDescription ?? data?.Message ?? data?.message) ??
            `Hubtel status ${rawStatusCode}`,
          httpStatus: response.status,
          retryable: false,
          metadata: segmentsInfo,
          timestamp: nowIso(ctx),
        };
      }

      const messageId = cleanString(data?.MessageId ?? data?.messageId) ?? null;
      return {
        ok: true,
        status: 'sent',
        channel: this.channel,
        providerKey: this.providerKey,
        recipient,
        providerMessageId: messageId,
        httpStatus: response.status,
        retryable: false,
        metadata: {
          ...segmentsInfo,
          ...(typeof data?.Rate === 'number' ? { rate: data.Rate } : {}),
        },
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
        errorMessage: error instanceof Error ? error.message : 'Hubtel network request failed',
        retryable: true,
        metadata: segmentsInfo,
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
      buildPublicConfig: buildHubtelPublicConfig,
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
          errorMessage: error instanceof Error ? error.message : 'Invalid SMS message',
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
    });

    return summarizeBatch(this.channel, this.providerKey, results);
  }
}
