import {
  AppError,
  CURRENCY_METADATA,
  type CurrencyCode,
  DEFAULT_CURRENCY,
  ProviderNotConfiguredError,
  SUPPORTED_CURRENCIES,
  normalizeGhanaPhone,
} from '@school360/shared';
import { telecelCashConfigSchema } from '@school360/validation';
import {
  DEFAULT_PAYMENT_TIMEOUT_MS,
  executeJsonRequest,
  isPlainObject,
  mapZodIssuesToValidation,
  normalizeEnvMap,
  normalizeString,
  resolveFetch,
  resolveNodeEnv,
  resolveSchoolConfig,
  validateCallbackUrlForEnv,
  validateCommonPaymentInput,
  validateReferenceParam,
  verifyHmacHexSignature,
} from '../config';
import type {
  ConfigValidationErrorDetail,
  ConfigValidationResult,
  InitializePaymentInput,
  InitializePaymentResult,
  NodeEnvMode,
  PaymentProvider,
  PaymentProviderContext,
  PaymentProviderHealthResult,
  TelecelCashConfigInput,
  VerifyPaymentResult,
  WebhookHeaders,
  WebhookRawBody,
  WebhookVerificationResult,
} from '../types';

const SANDBOX_TELECEL_BASE_URL = 'https://sandbox.telecelcash.com.gh/api/v1';
const PRODUCTION_TELECEL_BASE_URL = 'https://api.telecelcash.com.gh/api/v1';

const TELECEL_FIELD_KEY_MAP: Record<string, string> = {
  merchant_id: 'TELECEL_CASH_MERCHANT_ID',
  api_key: 'TELECEL_CASH_API_KEY',
  api_secret: 'TELECEL_CASH_API_SECRET',
  callback_url: 'TELECEL_CASH_CALLBACK_URL',
  base_url: 'TELECEL_CASH_BASE_URL',
  environment: 'TELECEL_CASH_ENV',
};

interface ResolvedTelecelRuntime {
  configured: boolean;
  isEnabled: boolean;
  mode: 'test' | 'live';
  baseUrl: string;
  config: TelecelCashConfigInput | null;
  missingKeys: string[];
  errors: ConfigValidationErrorDetail[];
  publicConfig: Record<string, unknown>;
}

function parseOptionalCurrency(raw: unknown): CurrencyCode | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(upper)
    ? (upper as CurrencyCode)
    : null;
}

export class TelecelCashPaymentProvider implements PaymentProvider<TelecelCashConfigInput> {
  readonly providerKey = 'telecel_cash' as const;
  readonly category = 'mobile_money' as const;
  readonly displayName = 'Telecel Cash';

  validateConfig(
    rawConfig: unknown,
    options?: { nodeEnv?: NodeEnvMode },
  ): ConfigValidationResult<TelecelCashConfigInput> {
    const nodeEnv = options?.nodeEnv ?? 'development';
    const candidate: Record<string, unknown> = isPlainObject(rawConfig)
      ? { ...rawConfig, provider_key: 'telecel_cash' }
      : {};
    const parsed = telecelCashConfigSchema.safeParse(candidate);

    const missingKeys = new Set<string>();
    const errors: ConfigValidationErrorDetail[] = [];

    if (!parsed.success) {
      const mapped = mapZodIssuesToValidation(parsed.error.issues, TELECEL_FIELD_KEY_MAP);
      for (const k of mapped.missingKeys) missingKeys.add(k);
      errors.push(...mapped.errors);
    }

    const callbackCandidate = normalizeString(candidate.callback_url);
    if (callbackCandidate) {
      const cbErr = validateCallbackUrlForEnv(
        callbackCandidate,
        nodeEnv,
        TELECEL_FIELD_KEY_MAP.callback_url,
      );
      if (cbErr) {
        missingKeys.add(cbErr.field);
        errors.push(cbErr);
      }
    }

    const baseUrlCandidate = normalizeString(candidate.base_url);
    if (baseUrlCandidate) {
      const baseErr = validateCallbackUrlForEnv(
        baseUrlCandidate,
        nodeEnv,
        TELECEL_FIELD_KEY_MAP.base_url,
      );
      if (baseErr) {
        missingKeys.add(baseErr.field);
        errors.push(baseErr);
      }
    }

    if (!parsed.success || errors.length > 0) {
      return {
        valid: false,
        config: null,
        missingKeys: [...missingKeys],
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

  private resolveRuntime(ctx: PaymentProviderContext): ResolvedTelecelRuntime {
    const nodeEnv = resolveNodeEnv(ctx);
    const envMap = normalizeEnvMap(ctx.env as Record<string, unknown> | undefined);
    const schoolConfig = resolveSchoolConfig(ctx, this.providerKey);
    const pub = isPlainObject(schoolConfig?.config_public) ? schoolConfig.config_public : {};
    const sec = isPlainObject(schoolConfig?.secrets) ? schoolConfig.secrets : {};

    const isEnabled = schoolConfig ? schoolConfig.is_enabled : true;

    const environmentRaw =
      normalizeString(pub.environment) ??
      envMap.TELECEL_CASH_ENV ??
      (schoolConfig?.mode === 'live' ? 'production' : 'sandbox');
    const environment: 'sandbox' | 'production' =
      environmentRaw === 'production' ? 'production' : 'sandbox';

    const merchantId = normalizeString(pub.merchant_id) ?? envMap.TELECEL_CASH_MERCHANT_ID;
    const apiKey = normalizeString(sec.api_key) ?? envMap.TELECEL_CASH_API_KEY;
    const apiSecret = normalizeString(sec.api_secret) ?? envMap.TELECEL_CASH_API_SECRET;
    const callbackUrl = normalizeString(pub.callback_url) ?? envMap.TELECEL_CASH_CALLBACK_URL;
    const defaultBaseUrl =
      environment === 'production' ? PRODUCTION_TELECEL_BASE_URL : SANDBOX_TELECEL_BASE_URL;
    const baseUrl =
      normalizeString(pub.base_url) ?? envMap.TELECEL_CASH_BASE_URL ?? defaultBaseUrl;

    const validation = this.validateConfig(
      {
        provider_key: 'telecel_cash',
        merchant_id: merchantId,
        api_key: apiKey,
        api_secret: apiSecret,
        callback_url: callbackUrl,
        environment,
        base_url: baseUrl,
      },
      { nodeEnv },
    );

    const missingKeys = [...validation.missingKeys];
    if (!isEnabled && !missingKeys.includes('is_enabled')) {
      missingKeys.unshift('is_enabled');
    }

    const mode: 'test' | 'live' = environment === 'production' ? 'live' : 'test';
    const publicConfig: Record<string, unknown> = {
      environment,
      base_url: baseUrl,
      ...(merchantId ? { merchant_id: merchantId } : {}),
      ...(callbackUrl ? { callback_url: callbackUrl } : {}),
    };

    if (!isEnabled || !validation.valid) {
      return {
        configured: false,
        isEnabled,
        mode,
        baseUrl,
        config: null,
        missingKeys,
        errors: validation.errors,
        publicConfig,
      };
    }

    return {
      configured: true,
      isEnabled: true,
      mode,
      baseUrl: baseUrl.replace(/\/+$/, ''),
      config: validation.config,
      missingKeys: [],
      errors: [],
      publicConfig,
    };
  }

  async healthCheck(ctx: PaymentProviderContext): Promise<PaymentProviderHealthResult> {
    const runtime = this.resolveRuntime(ctx);
    return {
      providerKey: this.providerKey,
      category: this.category,
      displayName: this.displayName,
      configured: runtime.configured,
      status: runtime.configured ? 'READY' : 'NOT_CONFIGURED',
      missingKeys: runtime.missingKeys,
      mode: runtime.mode,
      checkedAt: new Date().toISOString(),
      message: runtime.configured
        ? 'Telecel Cash configuration is valid'
        : !runtime.isEnabled
          ? 'Telecel Cash is disabled for this school'
          : (runtime.errors[0]?.reason ?? 'Telecel Cash credentials are not configured'),
      publicConfig: runtime.publicConfig,
    };
  }

  async initializePayment(
    ctx: PaymentProviderContext,
    input: InitializePaymentInput,
  ): Promise<InitializePaymentResult> {
    const runtime = this.resolveRuntime(ctx);
    if (!runtime.configured || !runtime.config) {
      throw new ProviderNotConfiguredError({
        providerKey: this.providerKey,
        channel: 'payment',
        missingKeys: runtime.missingKeys,
        message: runtime.errors[0]?.reason,
      });
    }

    const schoolConfig = resolveSchoolConfig(ctx, this.providerKey);
    const nodeEnv = resolveNodeEnv(ctx);
    const common = validateCommonPaymentInput(input, schoolConfig, nodeEnv);

    const normalizedPhone = normalizeGhanaPhone(input.payerPhone ?? '');
    const msisdn = normalizedPhone.slice(1);
    const decimals = CURRENCY_METADATA[common.currency].decimals;
    const callbackUrl = normalizeString(input.callbackUrl) ?? runtime.config.callback_url;

    const fetchFn = resolveFetch(ctx);
    const res = await executeJsonRequest(
      fetchFn,
      `${runtime.baseUrl}/payments/request`,
      {
        method: 'POST',
        headers: {
          'X-Merchant-Id': runtime.config.merchant_id,
          'X-Api-Key': runtime.config.api_key,
          Authorization: `Bearer ${runtime.config.api_key}`,
          'Content-Type': 'application/json',
          ...(input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          merchant_id: runtime.config.merchant_id,
          reference: common.reference,
          amount: common.amount.toFixed(decimals),
          currency: common.currency,
          msisdn,
          callback_url: callbackUrl,
          description: input.description ?? 'School fee payment',
        }),
      },
      ctx.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS,
    );

    if (!res.ok || !res.body) {
      const upstreamMsg = normalizeString(res.body?.message) ?? `Telecel Cash HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `Telecel Cash initialization failed: ${upstreamMsg}`,
      });
    }

    const dataObj = isPlainObject(res.body.data) ? res.body.data : res.body;
    const externalReference =
      normalizeString(dataObj.transaction_id) ??
      normalizeString(dataObj.external_reference) ??
      normalizeString(dataObj.reference) ??
      common.reference;

    return {
      providerKey: this.providerKey,
      category: this.category,
      reference: common.reference,
      externalReference,
      status: 'pending',
      amount: common.amount,
      currency: common.currency,
      amountMinorUnits: common.amountMinorUnits,
      rawProviderStatus: normalizeString(dataObj.status) ?? 'PENDING',
      initializedAt: new Date().toISOString(),
    };
  }

  async verifyPayment(
    ctx: PaymentProviderContext,
    reference: string,
  ): Promise<VerifyPaymentResult> {
    const runtime = this.resolveRuntime(ctx);
    if (!runtime.configured || !runtime.config) {
      throw new ProviderNotConfiguredError({
        providerKey: this.providerKey,
        channel: 'payment',
        missingKeys: runtime.missingKeys,
        message: runtime.errors[0]?.reason,
      });
    }

    const trimmedRef = validateReferenceParam(reference);
    const fetchFn = resolveFetch(ctx);
    const res = await executeJsonRequest(
      fetchFn,
      `${runtime.baseUrl}/payments/status/${encodeURIComponent(trimmedRef)}`,
      {
        method: 'GET',
        headers: {
          'X-Merchant-Id': runtime.config.merchant_id,
          'X-Api-Key': runtime.config.api_key,
          Authorization: `Bearer ${runtime.config.api_key}`,
        },
      },
      ctx.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS,
    );

    if (!res.ok || !res.body) {
      const upstreamMsg = normalizeString(res.body?.message) ?? `Telecel Cash HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `Telecel Cash verification failed: ${upstreamMsg}`,
      });
    }

    const dataObj = isPlainObject(res.body.data) ? res.body.data : res.body;
    const rawStatus = (normalizeString(dataObj.status) ?? 'FAILED').toUpperCase();
    const parsedCurrency = parseOptionalCurrency(dataObj.currency) ?? DEFAULT_CURRENCY;
    const rawAmount = dataObj.amount !== undefined ? Number(dataObj.amount) : Number.NaN;
    const amount = Number.isFinite(rawAmount) ? rawAmount : null;

    let status: VerifyPaymentResult['status'] = 'failed';
    let verified = false;
    if (rawStatus === 'SUCCEEDED' || rawStatus === 'SUCCESS' || rawStatus === 'COMPLETED') {
      status = 'succeeded';
      verified = true;
    } else if (rawStatus === 'PENDING' || rawStatus === 'PROCESSING') {
      status = 'pending';
    } else if (rawStatus === 'CANCELLED') {
      status = 'cancelled';
    }

    return {
      providerKey: this.providerKey,
      reference: trimmedRef,
      externalReference:
        normalizeString(dataObj.transaction_id) ??
        normalizeString(dataObj.reference) ??
        trimmedRef,
      status,
      verified,
      amount,
      currency: amount !== null ? parsedCurrency : null,
      paidAt: verified ? (normalizeString(dataObj.paid_at) ?? new Date().toISOString()) : null,
      failureReason: verified ? null : (normalizeString(dataObj.reason) ?? null),
      rawProviderStatus: rawStatus,
      checkedAt: new Date().toISOString(),
    };
  }

  verifyWebhookSignature(
    headers: WebhookHeaders,
    rawBody: WebhookRawBody,
    secret: string,
  ): WebhookVerificationResult {
    return verifyHmacHexSignature({
      providerKey: this.providerKey,
      headers,
      headerCandidates: ['x-telecel-signature', 'x-webhook-signature', 'x-signature'],
      rawBody,
      secret,
      algorithm: 'sha256',
    });
  }
}
