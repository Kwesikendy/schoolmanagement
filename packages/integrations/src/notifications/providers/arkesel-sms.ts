import { ValidationError } from '@school360/shared';
import { arkeselSmsConfigSchema } from '@school360/validation';
import type {
  ArkeselSmsConfigInput,
  ConfigValidationResult,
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
  isPlainObject,
  mapHttpStatusToProviderError,
  normalizeNotificationPhone,
  nowIso,
  resolveExternalProviderConfig,
  resolveNotificationFetch,
  safeParseJson,
  summarizeBatch,
  validateWithZodSchema,
} from '../utils';

const ARKESEL_SMS_URL = 'https://sms.arkesel.com/api/v2/sms/send';

function buildArkeselPublicConfig(
  raw: Record<string, unknown>,
  parsed?: ArkeselSmsConfigInput,
): Record<string, unknown> {
  const senderId = parsed?.sender_id ?? cleanString(raw.sender_id);
  return senderId ? { sender_id: senderId } : {};
}

function extractArkeselMessageId(body: Record<string, unknown> | null, idx = 0): string | null {
  if (!body) return null;
  if (Array.isArray(body.data)) {
    const entry = body.data[idx];
    if (isPlainObject(entry)) {
      return cleanString(entry.id) ?? null;
    }
  }
  if (isPlainObject(body.data)) {
    return cleanString(body.data.id) ?? null;
  }
  return cleanString(body.id) ?? null;
}

export class ArkeselSmsProvider
  implements NotificationProvider<'sms', 'arkesel_sms', ArkeselSmsConfigInput>
{
  readonly channel = 'sms' as const;
  readonly providerKey = 'arkesel_sms' as const;
  readonly displayName = 'Arkesel SMS';

  validateConfig(rawConfig: unknown): ConfigValidationResult<ArkeselSmsConfigInput> {
    return validateWithZodSchema(
      rawConfig,
      this.providerKey,
      arkeselSmsConfigSchema,
      ['api_key', 'sender_id'],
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
      buildPublicConfig: buildArkeselPublicConfig,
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
        ? 'Arkesel SMS provider is configured'
        : (resolved.errors[0]?.reason ?? 'Arkesel SMS credentials are not configured'),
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
      buildPublicConfig: buildArkeselPublicConfig,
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

    try {
      const response = await fetchFn(ARKESEL_SMS_URL, {
        method: 'POST',
        headers: {
          'api-key': config.api_key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: config.sender_id,
          message: bodyText,
          recipients: [recipient.slice(1)],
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
          errorMessage: cleanString(data?.message) ?? `Arkesel HTTP ${response.status}`,
          httpStatus: response.status,
          retryable: mapped.retryable,
          metadata: segmentsInfo,
          timestamp: nowIso(ctx),
        };
      }

      if (data?.status !== undefined && data.status !== 'success') {
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient,
          providerMessageId: null,
          errorCode: 'PROVIDER_REJECTED',
          errorMessage: cleanString(data.message) ?? 'Arkesel rejected SMS request',
          httpStatus: response.status,
          retryable: false,
          metadata: segmentsInfo,
          timestamp: nowIso(ctx),
        };
      }

      return {
        ok: true,
        status: 'sent',
        channel: this.channel,
        providerKey: this.providerKey,
        recipient,
        providerMessageId: extractArkeselMessageId(data, 0),
        httpStatus: response.status,
        retryable: false,
        metadata: segmentsInfo,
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
        errorMessage: error instanceof Error ? error.message : 'Arkesel network request failed',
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
    const { config } = assertExternalProviderConfigured({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildArkeselPublicConfig,
    });

    if (messages.length === 0) {
      return summarizeBatch(this.channel, this.providerKey, []);
    }

    const results = new Array<NotificationSendResult>(messages.length);
    const grouped = new Map<string, Array<{ index: number; recipient: string }>>();

    for (let i = 0; i < messages.length; i += 1) {
      const msg = messages[i];
      if (!msg) continue;
      try {
        assertTenantMessageMatch(ctx, msg, this.channel);
        const recipient = normalizeNotificationPhone(msg.to);
        const bodyText = cleanString(msg.body);
        if (!bodyText) {
          throw new ValidationError('SMS body is required', [
            { field: 'body', reason: 'Message body cannot be empty' },
          ]);
        }
        const list = grouped.get(bodyText) ?? [];
        list.push({ index: i, recipient });
        grouped.set(bodyText, list);
      } catch (error) {
        results[i] = {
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
    }

    const fetchFn = resolveNotificationFetch(ctx);
    const CHUNK_SIZE = 100;

    for (const [bodyText, entries] of grouped.entries()) {
      const segmentsInfo = calculateSmsSegments(bodyText);
      for (let offset = 0; offset < entries.length; offset += CHUNK_SIZE) {
        const chunk = entries.slice(offset, offset + CHUNK_SIZE);
        try {
          const response = await fetchFn(ARKESEL_SMS_URL, {
            method: 'POST',
            headers: {
              'api-key': config.api_key,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              sender: config.sender_id,
              message: bodyText,
              recipients: chunk.map((entry) => entry.recipient.slice(1)),
            }),
            signal: AbortSignal.timeout(DEFAULT_NOTIFICATION_TIMEOUT_MS),
          });

          const data = await safeParseJson(response);
          if (!response.ok || (data?.status !== undefined && data.status !== 'success')) {
            const mapped = response.ok
              ? { errorCode: 'PROVIDER_REJECTED', retryable: false }
              : mapHttpStatusToProviderError(response.status);
            for (const entry of chunk) {
              results[entry.index] = {
                ok: false,
                status: 'failed' as const,
                channel: this.channel,
                providerKey: this.providerKey,
                recipient: entry.recipient,
                providerMessageId: null,
                errorCode: mapped.errorCode,
                errorMessage:
                  cleanString(data?.message) ?? `Arkesel batch HTTP ${response.status}`,
                httpStatus: response.status,
                retryable: mapped.retryable,
                metadata: segmentsInfo,
                timestamp: nowIso(ctx),
              };
            }
            continue;
          }

          chunk.forEach((entry, idx) => {
            results[entry.index] = {
              ok: true,
              status: 'sent',
              channel: this.channel,
              providerKey: this.providerKey,
              recipient: entry.recipient,
              providerMessageId: extractArkeselMessageId(data, idx),
              httpStatus: response.status,
              retryable: false,
              metadata: segmentsInfo,
              timestamp: nowIso(ctx),
            };
          });
        } catch (error) {
          for (const entry of chunk) {
            results[entry.index] = {
              ok: false,
              status: 'failed' as const,
              channel: this.channel,
              providerKey: this.providerKey,
              recipient: entry.recipient,
              providerMessageId: null,
              errorCode: 'PROVIDER_NETWORK_ERROR',
              errorMessage:
                error instanceof Error ? error.message : 'Arkesel batch network request failed',
              retryable: true,
              metadata: segmentsInfo,
              timestamp: nowIso(ctx),
            };
          }
        }
      }
    }

    return summarizeBatch(this.channel, this.providerKey, results);
  }
}
