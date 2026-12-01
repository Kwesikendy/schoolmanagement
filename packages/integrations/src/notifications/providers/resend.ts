import { ValidationError } from '@school360/shared';
import { resendEmailConfigSchema } from '@school360/validation';
import type {
  ConfigValidationResult,
  NotificationBatchResult,
  NotificationExecutionContext,
  NotificationHealthCheckOptions,
  NotificationMessage,
  NotificationProvider,
  NotificationProviderHealth,
  NotificationSendResult,
  ResendEmailConfigInput,
} from '../types';
import {
  DEFAULT_NOTIFICATION_TIMEOUT_MS,
  assertExternalProviderConfigured,
  assertNoCrlf,
  assertTenantMessageMatch,
  cleanString,
  mapHttpStatusToProviderError,
  normalizeEmailAddress,
  nowIso,
  resolveExternalProviderConfig,
  resolveNotificationFetch,
  safeParseJson,
  summarizeBatch,
  validateWithZodSchema,
} from '../utils';

const RESEND_EMAIL_URL = 'https://api.resend.com/emails';
const RESEND_BATCH_URL = 'https://api.resend.com/emails/batch';

function buildResendPublicConfig(
  raw: Record<string, unknown>,
  parsed?: ResendEmailConfigInput,
): Record<string, unknown> {
  const fromAddress = parsed?.from_address ?? cleanString(raw.from_address);
  const fromName = parsed?.from_name ?? cleanString(raw.from_name) ?? 'MasterMade School360';
  return {
    ...(fromAddress ? { from_address: fromAddress } : {}),
    from_name: fromName,
  };
}

function formatFromHeader(config: ResendEmailConfigInput): string {
  const cleanName = assertNoCrlf(config.from_name, 'from_name').replace(/"/g, "'");
  const cleanAddr = normalizeEmailAddress(config.from_address, 'from_address');
  return cleanName ? `"${cleanName}" <${cleanAddr}>` : cleanAddr;
}

function prepareEmailPayload(
  config: ResendEmailConfigInput,
  message: NotificationMessage,
): Record<string, unknown> {
  const to = normalizeEmailAddress(message.to, 'to');
  const subject = cleanString(message.subject ?? message.title);
  if (!subject) {
    throw new ValidationError('Email subject is required', [
      { field: 'subject', reason: 'Subject cannot be empty' },
    ]);
  }
  assertNoCrlf(subject, 'subject');

  const textBody = cleanString(message.body);
  const htmlBody = cleanString(message.htmlBody);
  if (!textBody && !htmlBody) {
    throw new ValidationError('Email body is required', [
      { field: 'body', reason: 'Either text body or htmlBody must be provided' },
    ]);
  }

  const replyTo = message.replyTo ? normalizeEmailAddress(message.replyTo, 'replyTo') : undefined;

  return {
    from: formatFromHeader(config),
    to: [to],
    subject,
    ...(textBody ? { text: textBody } : {}),
    ...(htmlBody ? { html: htmlBody } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
  };
}

export class ResendEmailProvider
  implements NotificationProvider<'email', 'resend', ResendEmailConfigInput>
{
  readonly channel = 'email' as const;
  readonly providerKey = 'resend' as const;
  readonly displayName = 'Resend Email';

  validateConfig(rawConfig: unknown): ConfigValidationResult<ResendEmailConfigInput> {
    return validateWithZodSchema(
      rawConfig,
      this.providerKey,
      resendEmailConfigSchema,
      ['api_key', 'from_address'],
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
      buildPublicConfig: buildResendPublicConfig,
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
        ? 'Resend email provider is configured'
        : (resolved.errors[0]?.reason ?? 'Resend credentials are not configured'),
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
      buildPublicConfig: buildResendPublicConfig,
    });

    assertTenantMessageMatch(ctx, message, this.channel);
    const payload = prepareEmailPayload(config, message);
    const recipient = normalizeEmailAddress(message.to, 'to');
    const fetchFn = resolveNotificationFetch(ctx);

    try {
      const response = await fetchFn(RESEND_EMAIL_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.api_key}`,
          'Content-Type': 'application/json',
          ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(DEFAULT_NOTIFICATION_TIMEOUT_MS),
      });

      const body = await safeParseJson(response);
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
          errorMessage: cleanString(body?.message) ?? `Resend HTTP ${response.status}`,
          httpStatus: response.status,
          retryable: mapped.retryable,
          timestamp: nowIso(ctx),
        };
      }

      const id = cleanString(body?.id) ?? null;
      return {
        ok: true,
        status: 'sent',
        channel: this.channel,
        providerKey: this.providerKey,
        recipient,
        providerMessageId: id,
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
        errorMessage: error instanceof Error ? error.message : 'Resend network request failed',
        retryable: true,
        timestamp: nowIso(ctx),
      };
    }
  }

  async sendBatch(
    ctx: NotificationExecutionContext,
    messages: readonly NotificationMessage[],
  ): Promise<NotificationBatchResult> {
    const { config } = assertExternalProviderConfigured({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildResendPublicConfig,
    });

    if (messages.length === 0) {
      return summarizeBatch(this.channel, this.providerKey, []);
    }

    const validEntries: Array<{
      index: number;
      recipient: string;
      payload: Record<string, unknown>;
    }> = [];
    const results = new Array<NotificationSendResult>(messages.length);

    for (let i = 0; i < messages.length; i += 1) {
      const msg = messages[i];
      if (!msg) continue;
      try {
        assertTenantMessageMatch(ctx, msg, this.channel);
        const payload = prepareEmailPayload(config, msg);
        validEntries.push({ index: i, recipient: normalizeEmailAddress(msg.to, 'to'), payload });
      } catch (error) {
        results[i] = {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient: msg.to,
          providerMessageId: null,
          errorCode: error instanceof ValidationError ? error.code : 'ERR_VALIDATION_FAILED',
          errorMessage: error instanceof Error ? error.message : 'Invalid email message',
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
    }

    const fetchFn = resolveNotificationFetch(ctx);
    const CHUNK_SIZE = 100;

    for (let offset = 0; offset < validEntries.length; offset += CHUNK_SIZE) {
      const chunk = validEntries.slice(offset, offset + CHUNK_SIZE);
      try {
        const response = await fetchFn(RESEND_BATCH_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.api_key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(chunk.map((item) => item.payload)),
          signal: AbortSignal.timeout(DEFAULT_NOTIFICATION_TIMEOUT_MS),
        });

        const body = await safeParseJson(response);
        if (!response.ok) {
          const mapped = mapHttpStatusToProviderError(response.status);
          for (const item of chunk) {
            results[item.index] = {
              ok: false,
              status: 'failed' as const,
              channel: this.channel,
              providerKey: this.providerKey,
              recipient: item.recipient,
              providerMessageId: null,
              errorCode: mapped.errorCode,
              errorMessage: cleanString(body?.message) ?? `Resend batch HTTP ${response.status}`,
              httpStatus: response.status,
              retryable: mapped.retryable,
              timestamp: nowIso(ctx),
            };
          }
          continue;
        }

        const dataArray = Array.isArray(body?.data) ? body.data : [];
        chunk.forEach((item, chunkIdx) => {
          const entry = dataArray[chunkIdx] as Record<string, unknown> | undefined;
          const id = cleanString(entry?.id) ?? null;
          results[item.index] = {
            ok: true,
            status: 'sent',
            channel: this.channel,
            providerKey: this.providerKey,
            recipient: item.recipient,
            providerMessageId: id,
            httpStatus: response.status,
            retryable: false,
            timestamp: nowIso(ctx),
          };
        });
      } catch (error) {
        for (const item of chunk) {
          results[item.index] = {
            ok: false,
            status: 'failed' as const,
            channel: this.channel,
            providerKey: this.providerKey,
            recipient: item.recipient,
            providerMessageId: null,
            errorCode: 'PROVIDER_NETWORK_ERROR',
            errorMessage: error instanceof Error ? error.message : 'Resend batch request failed',
            retryable: true,
            timestamp: nowIso(ctx),
          };
        }
      }
    }

    return summarizeBatch(this.channel, this.providerKey, results);
  }
}
