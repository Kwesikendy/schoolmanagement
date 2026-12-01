import { createPrivateKey, createSign } from 'node:crypto';
import { ValidationError } from '@school360/shared';
import { pushFcmConfigSchema } from '@school360/validation';
import type {
  ConfigValidationResult,
  NotificationBatchResult,
  NotificationExecutionContext,
  NotificationHealthCheckOptions,
  NotificationMessage,
  NotificationProvider,
  NotificationProviderHealth,
  NotificationSendResult,
  PushFcmConfigInput,
} from '../types';
import {
  DEFAULT_NOTIFICATION_TIMEOUT_MS,
  assertExternalProviderConfigured,
  assertTenantMessageMatch,
  cleanString,
  mapHttpStatusToProviderError,
  nowIso,
  resolveExternalProviderConfig,
  resolveNotificationFetch,
  runWithConcurrency,
  safeParseJson,
  summarizeBatch,
  validateActionUrl,
  validateWithZodSchema,
} from '../utils';

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

interface CachedAccessToken {
  token: string;
  expiresAtMs: number;
}

class InvalidCredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidCredentialError';
  }
}

function buildFcmPublicConfig(
  raw: Record<string, unknown>,
  parsed?: PushFcmConfigInput,
): Record<string, unknown> {
  const projectId = parsed?.project_id ?? cleanString(raw.project_id);
  const clientEmail = parsed?.client_email ?? cleanString(raw.client_email);
  return {
    ...(projectId ? { project_id: projectId } : {}),
    ...(clientEmail ? { client_email: clientEmail } : {}),
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function buildFcmDataMap(
  message: NotificationMessage,
  actionUrl: string | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (message.category) {
    out.category = String(message.category);
  }
  if (actionUrl) {
    out.action_url = actionUrl;
  }
  if (message.metadata) {
    for (const [k, v] of Object.entries(message.metadata)) {
      if (v === undefined || v === null) continue;
      out[k] = typeof v === 'string' ? v : JSON.stringify(v);
    }
  }
  return out;
}

export class FcmPushProvider
  implements NotificationProvider<'push', 'fcm_push', PushFcmConfigInput>
{
  readonly channel = 'push' as const;
  readonly providerKey = 'fcm_push' as const;
  readonly displayName = 'Firebase Cloud Messaging (FCM)';

  private readonly tokenCache = new Map<string, CachedAccessToken>();

  validateConfig(rawConfig: unknown): ConfigValidationResult<PushFcmConfigInput> {
    return validateWithZodSchema(
      rawConfig,
      this.providerKey,
      pushFcmConfigSchema,
      ['project_id', 'client_email', 'private_key'],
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
      buildPublicConfig: buildFcmPublicConfig,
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
        ? 'FCM push provider is configured'
        : (resolved.errors[0]?.reason ?? 'FCM credentials are not configured'),
    };
  }

  private async getAccessToken(
    ctx: NotificationExecutionContext,
    config: PushFcmConfigInput,
  ): Promise<string> {
    const cacheKey = `${config.project_id}:${config.client_email}`;
    const nowMs = (ctx.now?.() ?? new Date()).getTime();
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expiresAtMs - 60_000 > nowMs) {
      return cached.token;
    }

    const normalizedKey = config.private_key.replace(/\\n/g, '\n');
    let keyObj: ReturnType<typeof createPrivateKey>;
    try {
      keyObj = createPrivateKey(normalizedKey);
    } catch {
      throw new InvalidCredentialError('Invalid FCM service account private key');
    }

    const iat = Math.floor(nowMs / 1000);
    const exp = iat + 3600;
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64UrlEncode(
      JSON.stringify({
        iss: config.client_email,
        scope: FCM_SCOPE,
        aud: GOOGLE_OAUTH_TOKEN_URL,
        iat,
        exp,
      }),
    );
    const signingInput = `${header}.${claims}`;
    const signer = createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = base64UrlEncode(signer.sign(keyObj));
    const assertion = `${signingInput}.${signature}`;

    const fetchFn = resolveNotificationFetch(ctx);
    const bodyParams = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });

    const tokenRes = await fetchFn(GOOGLE_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: bodyParams.toString(),
      signal: AbortSignal.timeout(DEFAULT_NOTIFICATION_TIMEOUT_MS),
    });

    const tokenJson = await safeParseJson(tokenRes);
    const accessToken = cleanString(tokenJson?.access_token);
    if (!tokenRes.ok || !accessToken) {
      throw new Error(
        cleanString(tokenJson?.error_description ?? tokenJson?.error) ??
          `Google OAuth token exchange failed (HTTP ${tokenRes.status})`,
      );
    }

    const expiresInSec =
      typeof tokenJson?.expires_in === 'number' && Number.isFinite(tokenJson.expires_in)
        ? tokenJson.expires_in
        : 3600;
    this.tokenCache.set(cacheKey, {
      token: accessToken,
      expiresAtMs: nowMs + expiresInSec * 1000,
    });
    return accessToken;
  }

  async send(
    ctx: NotificationExecutionContext,
    message: NotificationMessage,
  ): Promise<NotificationSendResult> {
    const { config } = assertExternalProviderConfigured({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildFcmPublicConfig,
    });

    assertTenantMessageMatch(ctx, message, this.channel);
    const deviceToken = cleanString(message.to);
    if (!deviceToken) {
      throw new ValidationError('FCM device token is required', [
        { field: 'to', reason: 'Device token cannot be empty' },
      ]);
    }
    const bodyText = cleanString(message.body);
    if (!bodyText) {
      throw new ValidationError('Push notification body is required', [
        { field: 'body', reason: 'Body cannot be empty' },
      ]);
    }
    const title = cleanString(message.title ?? message.subject) ?? 'Notification';
    const actionUrl = validateActionUrl(message.actionUrl);
    const dataMap = buildFcmDataMap(message, actionUrl);
    const fcmUrl = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.project_id)}/messages:send`;
    const fetchFn = resolveNotificationFetch(ctx);
    const cacheKey = `${config.project_id}:${config.client_email}`;

    try {
      const accessToken = await this.getAccessToken(ctx, config);
      const response = await fetchFn(fcmUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token: deviceToken,
            notification: {
              title,
              body: bodyText,
            },
            ...(Object.keys(dataMap).length > 0 ? { data: dataMap } : {}),
          },
        }),
        signal: AbortSignal.timeout(DEFAULT_NOTIFICATION_TIMEOUT_MS),
      });

      const data = await safeParseJson(response);
      if (response.status === 401) {
        this.tokenCache.delete(cacheKey);
      }

      if (!response.ok) {
        const mapped = mapHttpStatusToProviderError(response.status);
        const errObj =
          data && typeof data.error === 'object' && data.error !== null
            ? (data.error as Record<string, unknown>)
            : null;
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient: deviceToken,
          providerMessageId: null,
          errorCode: mapped.errorCode,
          errorMessage: cleanString(errObj?.message) ?? `FCM HTTP ${response.status}`,
          httpStatus: response.status,
          retryable: mapped.retryable,
          timestamp: nowIso(ctx),
        };
      }

      return {
        ok: true,
        status: 'sent',
        channel: this.channel,
        providerKey: this.providerKey,
        recipient: deviceToken,
        providerMessageId: cleanString(data?.name) ?? null,
        httpStatus: response.status,
        retryable: false,
        timestamp: nowIso(ctx),
      };
    } catch (error) {
      if (error instanceof InvalidCredentialError) {
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient: deviceToken,
          providerMessageId: null,
          errorCode: 'PROVIDER_INVALID_CREDENTIAL',
          errorMessage: error.message,
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
      return {
        ok: false,
        status: 'failed' as const,
        channel: this.channel,
        providerKey: this.providerKey,
        recipient: deviceToken,
        providerMessageId: null,
        errorCode: 'PROVIDER_NETWORK_ERROR',
        errorMessage: error instanceof Error ? error.message : 'FCM push request failed',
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
      buildPublicConfig: buildFcmPublicConfig,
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
          errorMessage: error instanceof Error ? error.message : 'Invalid push notification',
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
    });

    return summarizeBatch(this.channel, this.providerKey, results);
  }
}
