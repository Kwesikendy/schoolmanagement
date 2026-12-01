import {
  type NotificationChannel,
  type NotificationProviderKey,
  ProviderNotConfiguredError,
  TenantAccessError,
  ValidationError,
  maskSensitiveId,
  normalizeGhanaPhone,
} from '@school360/shared';
import { emailSchema, uuidSchema } from '@school360/validation';
import type { z } from 'zod';
import type {
  ConfigValidationErrorDetail,
  ConfigValidationResult,
  FetchLike,
  NotificationBatchResult,
  NotificationExecutionContext,
  NotificationMessage,
  NotificationSendResult,
} from './types';

export const DEFAULT_NOTIFICATION_TIMEOUT_MS = 15_000;

export const CHANNEL_PROVIDER_KEYS: Record<NotificationChannel, readonly NotificationProviderKey[]> =
  {
    email: ['resend', 'smtp'],
    sms: ['hubtel_sms', 'arkesel_sms'],
    whatsapp: ['meta_whatsapp'],
    push: ['fcm_push'],
    in_app: ['db_in_app'],
  };

export const PROVIDER_CHANNEL_MAP: Record<NotificationProviderKey, NotificationChannel> = {
  resend: 'email',
  smtp: 'email',
  hubtel_sms: 'sms',
  arkesel_sms: 'sms',
  meta_whatsapp: 'whatsapp',
  fcm_push: 'push',
  db_in_app: 'in_app',
};

export const DEFAULT_CHANNEL_PROVIDERS: Record<NotificationChannel, NotificationProviderKey> = {
  email: 'resend',
  sms: 'hubtel_sms',
  whatsapp: 'meta_whatsapp',
  push: 'fcm_push',
  in_app: 'db_in_app',
};

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function cleanString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function normalizeEnv(
  raw: Record<string, unknown> | undefined,
): Record<string, string | undefined> {
  const source = raw ?? (process.env as Record<string, string | undefined>);
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) {
    if (typeof v === 'string') {
      const trimmed = v.trim();
      out[k] = trimmed.length > 0 ? trimmed : undefined;
    }
  }
  return out;
}

export function parseBooleanFlag(value: unknown, fallback?: boolean): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  return fallback;
}

export function nowIso(ctx?: Pick<NotificationExecutionContext, 'now'>): string {
  return (ctx?.now?.() ?? new Date()).toISOString();
}

export function resolveNotificationFetch(ctx: NotificationExecutionContext): FetchLike {
  return ctx.fetchFn ?? ctx.fetchImpl ?? globalThis.fetch;
}

export function resolveNotificationIsEnabled(
  ctx: NotificationExecutionContext,
  providerKey: NotificationProviderKey,
): boolean {
  const schoolRec = ctx.schoolConfigs?.[providerKey];
  if (schoolRec !== undefined) {
    return schoolRec.isEnabled;
  }
  const platformRec = ctx.platformConfigs?.[providerKey];
  if (platformRec !== undefined) {
    return platformRec.isEnabled;
  }
  return true;
}

export function extractEnvProviderConfig(
  providerKey: NotificationProviderKey,
  rawEnv?: Record<string, unknown>,
): Record<string, unknown> {
  const env = normalizeEnv(rawEnv);
  switch (providerKey) {
    case 'resend':
      return {
        provider_key: 'resend',
        api_key: env.RESEND_API_KEY,
        from_address: env.EMAIL_FROM_ADDRESS,
        from_name: env.EMAIL_FROM_NAME,
      };
    case 'smtp': {
      const portNum = env.SMTP_PORT ? Number(env.SMTP_PORT) : undefined;
      return {
        provider_key: 'smtp',
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        secure: parseBooleanFlag(env.SMTP_SECURE, portNum === 465),
        from_address: env.EMAIL_FROM_ADDRESS,
        from_name: env.EMAIL_FROM_NAME,
      };
    }
    case 'hubtel_sms':
      return {
        provider_key: 'hubtel_sms',
        client_id: env.HUBTEL_CLIENT_ID,
        client_secret: env.HUBTEL_CLIENT_SECRET,
        sender_id: env.HUBTEL_SENDER_ID,
      };
    case 'arkesel_sms':
      return {
        provider_key: 'arkesel_sms',
        api_key: env.ARKESEL_API_KEY,
        sender_id: env.ARKESEL_SENDER_ID,
      };
    case 'meta_whatsapp':
      return {
        provider_key: 'meta_whatsapp',
        access_token: env.WHATSAPP_ACCESS_TOKEN,
        phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID,
        business_account_id: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
        verify_token: env.WHATSAPP_VERIFY_TOKEN,
      };
    case 'fcm_push':
      return {
        provider_key: 'fcm_push',
        project_id: env.FCM_PROJECT_ID,
        client_email: env.FCM_CLIENT_EMAIL,
        private_key: env.FCM_PRIVATE_KEY,
      };
    case 'db_in_app':
      return {
        provider_key: 'db_in_app',
        is_enabled: true,
      };
  }
}

export function mergeProviderConfig(
  ctx: NotificationExecutionContext,
  providerKey: NotificationProviderKey,
): { isEnabled: boolean; rawConfig: Record<string, unknown> } {
  const isEnabled = resolveNotificationIsEnabled(ctx, providerKey);
  const envPart = extractEnvProviderConfig(
    providerKey,
    ctx.env as Record<string, unknown> | undefined,
  );
  const merged: Record<string, unknown> = { ...envPart };

  const applyRecord = (rec?: {
    configPublic?: Record<string, unknown>;
    secrets?: Record<string, unknown>;
  }) => {
    if (!rec) return;
    for (const source of [rec.configPublic, rec.secrets]) {
      if (!isPlainObject(source)) continue;
      for (const [k, v] of Object.entries(source)) {
        if (v === undefined) continue;
        if (typeof v === 'string' && v.trim() === '') continue;
        merged[k] = v;
      }
    }
  };

  applyRecord(ctx.platformConfigs?.[providerKey]);
  applyRecord(ctx.schoolConfigs?.[providerKey]);
  merged.provider_key = providerKey;

  if (providerKey === 'db_in_app') {
    merged.is_enabled = isEnabled;
  }

  return { isEnabled, rawConfig: merged };
}

export function validateWithZodSchema<TConfig>(
  rawConfig: unknown,
  providerKey: NotificationProviderKey,
  schema: z.ZodType<TConfig, z.ZodTypeDef, unknown>,
  requiredFields: readonly string[],
): ConfigValidationResult<TConfig> {
  const candidate: Record<string, unknown> = isPlainObject(rawConfig)
    ? { ...rawConfig, provider_key: providerKey }
    : { provider_key: providerKey };

  const missingSet = new Set<string>();
  for (const field of requiredFields) {
    const val = candidate[field];
    if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
      missingSet.add(field);
    }
  }

  const parsed = schema.safeParse(candidate);
  if (!parsed.success) {
    const errors: ConfigValidationErrorDetail[] = [];
    for (const issue of parsed.error.issues) {
      const field = issue.path.join('.') || 'config';
      missingSet.add(field);
      errors.push({ field, reason: issue.message });
    }
    return {
      valid: false,
      config: null,
      missingKeys: [...missingSet],
      errors,
    };
  }

  return {
    valid: true,
    config: parsed.data,
    missingKeys: [],
    errors: [],
  };
}

export function resolveExternalProviderConfig<TConfig>(params: {
  ctx: NotificationExecutionContext;
  providerKey: NotificationProviderKey;
  validate: (rawConfig: unknown) => ConfigValidationResult<TConfig>;
  buildPublicConfig: (rawConfig: Record<string, unknown>, parsed?: TConfig) => Record<string, unknown>;
}):
  | {
      ok: true;
      isEnabled: true;
      config: TConfig;
      configPublic: Record<string, unknown>;
    }
  | {
      ok: false;
      isEnabled: boolean;
      missingKeys: string[];
      errors: ConfigValidationErrorDetail[];
      configPublic: Record<string, unknown>;
    } {
  const { ctx, providerKey, validate, buildPublicConfig } = params;
  const { isEnabled, rawConfig } = mergeProviderConfig(ctx, providerKey);
  const validation = validate(rawConfig);

  if (!isEnabled) {
    const missingKeys = [
      'is_enabled',
      ...(validation.valid ? [] : validation.missingKeys.filter((k) => k !== 'is_enabled')),
    ];
    return {
      ok: false,
      isEnabled: false,
      missingKeys,
      errors: [{ field: 'is_enabled', reason: `${providerKey} is disabled` }],
      configPublic: buildPublicConfig(rawConfig, validation.valid ? validation.config : undefined),
    };
  }

  if (!validation.valid) {
    return {
      ok: false,
      isEnabled: true,
      missingKeys: validation.missingKeys,
      errors: validation.errors,
      configPublic: buildPublicConfig(rawConfig),
    };
  }

  return {
    ok: true,
    isEnabled: true,
    config: validation.config,
    configPublic: buildPublicConfig(rawConfig, validation.config),
  };
}

export function assertExternalProviderConfigured<TConfig>(params: {
  ctx: NotificationExecutionContext;
  providerKey: NotificationProviderKey;
  validate: (rawConfig: unknown) => ConfigValidationResult<TConfig>;
  buildPublicConfig: (rawConfig: Record<string, unknown>, parsed?: TConfig) => Record<string, unknown>;
}): { config: TConfig; configPublic: Record<string, unknown> } {
  const resolved = resolveExternalProviderConfig(params);
  if (!resolved.ok) {
    throw new ProviderNotConfiguredError({
      providerKey: params.providerKey,
      channel: 'notification',
      missingKeys: resolved.missingKeys,
      message: resolved.errors[0]?.reason,
    });
  }
  return { config: resolved.config, configPublic: resolved.configPublic };
}

export function assertTenantMessageMatch(
  ctx: NotificationExecutionContext,
  message: NotificationMessage,
  expectedChannel: NotificationChannel,
): void {
  if (typeof ctx.schoolId !== 'string' || ctx.schoolId.trim().length === 0) {
    throw new TenantAccessError('Active school context is required for notifications');
  }
  if (message.schoolId !== undefined && message.schoolId !== ctx.schoolId) {
    throw new TenantAccessError(
      'Notification message schoolId does not match active tenant context',
    );
  }
  if (message.channel !== expectedChannel) {
    throw new ValidationError(
      `Message channel "${message.channel}" does not match provider channel "${expectedChannel}"`,
      [{ field: 'channel', reason: `Expected "${expectedChannel}"` }],
    );
  }
}

export function assertNoCrlf(value: string, field: string): string {
  if (/[\r\n\0]/.test(value)) {
    throw new ValidationError(`Invalid control characters in "${field}"`, [
      { field, reason: 'CR, LF, and NUL characters are not permitted' },
    ]);
  }
  return value;
}

export function normalizeEmailAddress(email: string, field = 'to'): string {
  assertNoCrlf(email, field);
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) {
    throw new ValidationError(`Invalid email address for "${field}"`, [
      { field, reason: parsed.error.issues[0]?.message ?? 'Invalid email address' },
    ]);
  }
  return parsed.data;
}

export function normalizeNotificationPhone(rawPhone: string): string {
  const compact = rawPhone.trim().replace(/[\s()-]/g, '');
  if (!compact) {
    throw new ValidationError('Recipient phone number is required', [
      { field: 'to', reason: 'Phone number cannot be empty' },
    ]);
  }

  if (
    compact.startsWith('+233') ||
    compact.startsWith('00233') ||
    compact.startsWith('233') ||
    compact.startsWith('0')
  ) {
    return normalizeGhanaPhone(compact);
  }

  if (!/^\+[1-9]\d{6,14}$/.test(compact)) {
    throw new ValidationError('Invalid international E.164 phone number', [
      { field: 'to', reason: 'Phone number must be a valid Ghana or E.164 number' },
    ]);
  }
  return compact;
}

export function validateActionUrl(actionUrl: string | null | undefined): string | null {
  if (actionUrl === undefined || actionUrl === null) return null;
  const trimmed = actionUrl.trim();
  if (!trimmed) return null;

  assertNoCrlf(trimmed, 'actionUrl');

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
      throw new ValidationError('Unsafe relative actionUrl', [
        { field: 'actionUrl', reason: 'Protocol-relative URLs are not allowed' },
      ]);
    }
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError('Invalid actionUrl', [
      { field: 'actionUrl', reason: 'Must be a valid relative path or http/https URL' },
    ]);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError('Unsafe actionUrl scheme', [
      { field: 'actionUrl', reason: 'Only relative paths and http/https URLs are allowed' },
    ]);
  }

  return trimmed;
}

export function validateUuidField(value: string, field: string): string {
  const parsed = uuidSchema.safeParse(value.trim());
  if (!parsed.success) {
    throw new ValidationError(`Invalid UUID for "${field}"`, [
      { field, reason: parsed.error.issues[0]?.message ?? 'Invalid UUID' },
    ]);
  }
  return parsed.data;
}

const GSM7_BASIC_CHARS = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà".split(
    '',
  ),
);
const GSM7_EXTENDED_CHARS = new Set('^{}\\[~]|€'.split(''));

export function calculateSmsSegments(body: string): {
  encoding: 'GSM-7' | 'UCS-2';
  charCount: number;
  segments: number;
} {
  let isGsm7 = true;
  let gsmSeptets = 0;

  for (const ch of body) {
    if (GSM7_BASIC_CHARS.has(ch)) {
      gsmSeptets += 1;
    } else if (GSM7_EXTENDED_CHARS.has(ch)) {
      gsmSeptets += 2;
    } else {
      isGsm7 = false;
      break;
    }
  }

  if (isGsm7) {
    if (gsmSeptets === 0) {
      return { encoding: 'GSM-7', charCount: 0, segments: 0 };
    }
    const segments = gsmSeptets <= 160 ? 1 : Math.ceil(gsmSeptets / 153);
    return { encoding: 'GSM-7', charCount: gsmSeptets, segments };
  }

  const ucs2Count = body.length;
  if (ucs2Count === 0) {
    return { encoding: 'UCS-2', charCount: 0, segments: 0 };
  }
  const segments = ucs2Count <= 70 ? 1 : Math.ceil(ucs2Count / 67);
  return { encoding: 'UCS-2', charCount: ucs2Count, segments };
}

export function mapHttpStatusToProviderError(status: number): {
  errorCode: string;
  retryable: boolean;
} {
  if (status === 401 || status === 403) {
    return { errorCode: 'PROVIDER_AUTH_ERROR', retryable: false };
  }
  if (status === 429) {
    return { errorCode: 'PROVIDER_RATE_LIMITED', retryable: true };
  }
  if (status >= 400 && status < 500) {
    return { errorCode: 'PROVIDER_REJECTED', retryable: false };
  }
  return { errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
}

export async function safeParseJson(response: Response): Promise<Record<string, unknown> | null> {
  const rawText = await response.text();
  if (!rawText) return null;
  try {
    const parsed: unknown = JSON.parse(rawText);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function maskUserIdentifier(user: string | undefined): string | undefined {
  if (!user) return undefined;
  return maskSensitiveId(user, { visibleStart: 2, visibleEnd: 2 });
}

export async function runWithConcurrency<TItem, TResult>(
  items: readonly TItem[],
  concurrency: number,
  worker: (item: TItem, index: number) => Promise<TResult>,
): Promise<TResult[]> {
  if (items.length === 0) return [];
  const results = new Array<TResult>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));

  const runWorker = async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      const item = items[idx];
      if (item !== undefined) {
        results[idx] = await worker(item, idx);
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

export function summarizeBatch(
  channel: NotificationChannel,
  providerKey: NotificationProviderKey,
  results: readonly NotificationSendResult[],
): NotificationBatchResult {
  const succeededCount = results.filter((r) => r.ok).length;
  return {
    channel,
    providerKey,
    total: results.length,
    succeededCount,
    failedCount: results.length - succeededCount,
    results: [...results],
  };
}
