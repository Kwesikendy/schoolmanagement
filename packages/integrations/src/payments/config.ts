import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  CURRENCY_METADATA,
  type CurrencyCode,
  DEFAULT_CURRENCY,
  type PaymentProviderKey,
  ValidationError,
} from '@school360/shared';
import {
  currencyCodeSchema,
  httpCallbackUrlSchema,
  positiveMoneyAmountSchema,
} from '@school360/validation';
import type { z } from 'zod';
import type {
  ConfigValidationErrorDetail,
  FetchLike,
  InitializePaymentInput,
  NodeEnvMode,
  PaymentProviderContext,
  SchoolPaymentConfigRecord,
  WebhookHeaders,
  WebhookRawBody,
  WebhookVerificationResult,
} from './types';

export const DEFAULT_PAYMENT_TIMEOUT_MS = 15_000;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function normalizeEnvMap(
  raw: Record<string, unknown> | undefined,
): Record<string, string | undefined> {
  const source = raw ?? (process.env as Record<string, string | undefined>);
  const cleaned: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      cleaned[key] = trimmed.length > 0 ? trimmed : undefined;
    }
  }
  return cleaned;
}

export function resolveNodeEnv(ctx?: Pick<PaymentProviderContext, 'env' | 'nodeEnv'>): NodeEnvMode {
  if (ctx?.nodeEnv) return ctx.nodeEnv;
  const envMap = normalizeEnvMap(ctx?.env as Record<string, unknown> | undefined);
  const raw = envMap.NODE_ENV;
  if (raw === 'production' || raw === 'test' || raw === 'development') {
    return raw;
  }
  const processNodeEnv = process.env.NODE_ENV;
  if (ctx?.env === undefined && (processNodeEnv === 'production' || processNodeEnv === 'test' || processNodeEnv === 'development')) {
    return processNodeEnv;
  }
  return 'development';
}

export function resolveSchoolConfig(
  ctx: PaymentProviderContext,
  providerKey: PaymentProviderKey,
): SchoolPaymentConfigRecord | null {
  const fromMap = ctx.schoolConfigs?.[providerKey];
  if (fromMap) return fromMap;
  if (ctx.schoolConfig && ctx.schoolConfig.provider_key === providerKey) {
    return ctx.schoolConfig;
  }
  return null;
}

export function resolveFetch(ctx: PaymentProviderContext): FetchLike {
  return ctx.fetchFn ?? globalThis.fetch;
}

export function validateCallbackUrlForEnv(
  url: string,
  nodeEnv: NodeEnvMode,
  fieldName = 'callback_url',
): ConfigValidationErrorDetail | null {
  const baseCheck = httpCallbackUrlSchema.safeParse(url);
  if (!baseCheck.success) {
    return {
      field: fieldName,
      reason: baseCheck.error.issues[0]?.message ?? 'Callback URL must use http: or https: protocol',
    };
  }
  if (nodeEnv === 'production') {
    const parsed = new URL(baseCheck.data);
    if (parsed.protocol !== 'https:') {
      return {
        field: fieldName,
        reason: 'Callback URL must use https: protocol when NODE_ENV is production',
      };
    }
  }
  return null;
}

export function mapZodIssuesToValidation(
  issues: readonly z.ZodIssue[],
  fieldToKeyMap?: Record<string, string>,
): { missingKeys: string[]; errors: ConfigValidationErrorDetail[] } {
  const missingSet = new Set<string>();
  const errors: ConfigValidationErrorDetail[] = [];

  for (const issue of issues) {
    const rawField = issue.path.join('.') || 'config';
    const mappedKey = fieldToKeyMap?.[rawField] ?? rawField;
    missingSet.add(mappedKey);
    errors.push({ field: mappedKey, reason: issue.message });
  }

  return { missingKeys: [...missingSet], errors };
}

export function validateCommonPaymentInput(
  input: InitializePaymentInput,
  schoolConfig: SchoolPaymentConfigRecord | null,
  nodeEnv: NodeEnvMode,
): {
  reference: string;
  amount: number;
  currency: CurrencyCode;
  amountMinorUnits: number;
} {
  const reference = input.reference.trim();
  if (!reference || reference.length > 100 || !/^[A-Za-z0-9._:-]+$/.test(reference)) {
    throw new ValidationError('Invalid payment reference', [
      {
        field: 'reference',
        reason: 'Reference must be 1-100 characters matching [A-Za-z0-9._:-]',
      },
    ]);
  }

  const amountResult = positiveMoneyAmountSchema.safeParse(input.amount);
  if (!amountResult.success) {
    throw new ValidationError(
      'Invalid payment amount',
      amountResult.error.issues.map((issue) => ({
        field: 'amount',
        reason: issue.message,
      })),
    );
  }

  const currencyResult = currencyCodeSchema.safeParse(
    (input.currency ?? DEFAULT_CURRENCY).toUpperCase(),
  );
  if (!currencyResult.success) {
    throw new ValidationError('Unsupported currency code', [
      { field: 'currency', reason: 'Currency must be one of GHS, USD, GBP, EUR, XOF, NGN' },
    ]);
  }

  const currency = currencyResult.data;
  if (
    schoolConfig?.supported_currencies &&
    schoolConfig.supported_currencies.length > 0 &&
    !schoolConfig.supported_currencies.map((c) => c.toUpperCase()).includes(currency)
  ) {
    throw new ValidationError(`Currency ${currency} is not enabled for this provider`, [
      {
        field: 'currency',
        reason: `Allowed currencies: ${schoolConfig.supported_currencies.join(', ')}`,
      },
    ]);
  }

  if (input.callbackUrl !== undefined) {
    const callbackIssue = validateCallbackUrlForEnv(input.callbackUrl, nodeEnv, 'callbackUrl');
    if (callbackIssue) {
      throw new ValidationError(callbackIssue.reason, [callbackIssue]);
    }
  }

  return {
    reference,
    amount: amountResult.data,
    currency,
    amountMinorUnits: toMinorUnits(amountResult.data, currency),
  };
}

export function validateReferenceParam(reference: string): string {
  const trimmed = reference.trim();
  if (!trimmed || trimmed.length > 100 || !/^[A-Za-z0-9._:-]+$/.test(trimmed)) {
    throw new ValidationError('Invalid payment reference', [
      {
        field: 'reference',
        reason: 'Reference must be 1-100 characters matching [A-Za-z0-9._:-]',
      },
    ]);
  }
  return trimmed;
}

export function toMinorUnits(amount: number, currency: CurrencyCode): number {
  const decimals = CURRENCY_METADATA[currency].decimals;
  const factor = 10 ** decimals;
  return Math.round(amount * factor);
}

export function fromMinorUnits(minorUnits: number, currency: CurrencyCode): number {
  const decimals = CURRENCY_METADATA[currency].decimals;
  const factor = 10 ** decimals;
  return Number((minorUnits / factor).toFixed(decimals));
}

export async function executeJsonRequest(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_PAYMENT_TIMEOUT_MS,
): Promise<{ status: number; ok: boolean; body: Record<string, unknown> | null; rawText: string }> {
  const response = await fetchFn(url, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(timeoutMs),
  });
  const rawText = await response.text();
  if (!rawText) {
    return { status: response.status, ok: response.ok, body: null, rawText: '' };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    return {
      status: response.status,
      ok: response.ok,
      body: isPlainObject(parsed) ? parsed : null,
      rawText,
    };
  } catch {
    return { status: response.status, ok: response.ok, body: null, rawText };
  }
}

export function getHeaderValue(
  headers: WebhookHeaders,
  headerCandidates: readonly string[],
): { headerName: string | null; value: string | null; ambiguous: boolean } {
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    for (const candidate of headerCandidates) {
      const value = headers.get(candidate);
      if (value !== null && value.trim().length > 0) {
        return { headerName: candidate.toLowerCase(), value: value.trim(), ambiguous: false };
      }
    }
    return { headerName: null, value: null, ambiguous: false };
  }

  const normalizedEntries = new Map<string, string | string[] | undefined>();
  for (const [key, val] of Object.entries(headers)) {
    normalizedEntries.set(key.toLowerCase(), val);
  }

  for (const candidate of headerCandidates) {
    const lower = candidate.toLowerCase();
    const raw = normalizedEntries.get(lower);
    if (Array.isArray(raw)) {
      if (raw.length === 1 && typeof raw[0] === 'string' && raw[0].trim().length > 0) {
        return { headerName: lower, value: raw[0].trim(), ambiguous: false };
      }
      if (raw.length > 1) {
        return { headerName: lower, value: null, ambiguous: true };
      }
    } else if (typeof raw === 'string' && raw.trim().length > 0) {
      return { headerName: lower, value: raw.trim(), ambiguous: false };
    }
  }

  return { headerName: null, value: null, ambiguous: false };
}

export function verifyHmacHexSignature(params: {
  providerKey: PaymentProviderKey;
  headers: WebhookHeaders;
  headerCandidates: readonly string[];
  rawBody: WebhookRawBody;
  secret: string;
  algorithm: 'sha512' | 'sha256';
}): WebhookVerificationResult {
  const { providerKey, headers, headerCandidates, rawBody, secret, algorithm } = params;

  if (typeof secret !== 'string' || secret.trim().length === 0) {
    return {
      valid: false,
      providerKey,
      signatureHeader: headerCandidates[0] ?? null,
      reason: 'Missing webhook secret',
    };
  }

  const headerLookup = getHeaderValue(headers, headerCandidates);
  if (headerLookup.ambiguous) {
    return {
      valid: false,
      providerKey,
      signatureHeader: headerLookup.headerName,
      reason: 'Ambiguous duplicate signature headers',
    };
  }
  if (!headerLookup.value || !headerLookup.headerName) {
    return {
      valid: false,
      providerKey,
      signatureHeader: headerCandidates[0] ?? null,
      reason: 'Missing webhook signature header',
    };
  }

  const expectedByteLen = algorithm === 'sha512' ? 64 : 32;
  const expectedHexLen = expectedByteLen * 2;
  const candidateHex = headerLookup.value.trim();

  if (candidateHex.length !== expectedHexLen || !/^[0-9a-f]+$/i.test(candidateHex)) {
    return {
      valid: false,
      providerKey,
      signatureHeader: headerLookup.headerName,
      reason: 'Malformed signature format',
    };
  }

  const bodyBuffer = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : Buffer.from(rawBody);
  const expectedHex = createHmac(algorithm, secret).update(bodyBuffer).digest('hex');

  const actualBuf = Buffer.from(candidateHex.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return {
      valid: false,
      providerKey,
      signatureHeader: headerLookup.headerName,
      reason: 'Invalid webhook signature',
    };
  }

  return {
    valid: true,
    providerKey,
    signatureHeader: headerLookup.headerName,
  };
}
