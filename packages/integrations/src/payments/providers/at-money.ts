import {
  AppError,
  CURRENCY_METADATA,
  type CurrencyCode,
  DEFAULT_CURRENCY,
  ProviderNotConfiguredError,
  SUPPORTED_CURRENCIES,
  normalizeGhanaPhone,
} from '@school360/shared';
import { atMoneyConfigSchema } from '@school360/validation';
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
  AtMoneyConfigInput,
  ConfigValidationErrorDetail,
  ConfigValidationResult,
  InitializePaymentInput,
  InitializePaymentResult,
  NodeEnvMode,
  PaymentProvider,
  PaymentProviderContext,
  PaymentProviderHealthResult,
  VerifyPaymentResult,
  WebhookHeaders,
  WebhookRawBody,
  WebhookVerificationResult,
} from '../types';

const SANDBOX_AT_MONEY_BASE_URL = 'https://sandbox.atmoney.com.gh/api/v1';
const PRODUCTION_AT_MONEY_BASE_URL = 'https://api.atmoney.com.gh/api/v1';

const AT_MONEY_FIELD_KEY_MAP: Record<string, string> = {
  merchant_id: 'AT_MONEY_MERCHANT_ID',
  api_key: 'AT_MONEY_API_KEY',
  api_secret: 'AT_MONEY_API_SECRET',
  callback_url: 'AT_MONEY_CALLBACK_URL',
  base_url: 'AT_MONEY_BASE_URL',
  environment: 'AT_MONEY_ENV',
};

interface ResolvedAtMoneyRuntime {
  configured: boolean;
  isEnabled: boolean;
  mode: 'test' | 'live';
  baseUrl: string;
  config: AtMoneyConfigInput | null;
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

export class AtMoneyPaymentProvider implements PaymentProvider<AtMoneyConfigInput> {
  readonly providerKey = 'at_money' as const;
  readonly category = 'mobile_money' as const;
  readonly displayName = 'AT Money';

  validateConfig(
    rawConfig: unknown,
    options?: { nodeEnv?: NodeEnvMode },
  ): ConfigValidationResult<AtMoneyConfigInput> {
    const nodeEnv = options?.nodeEnv ?? 'development';
    const candidate: Record<string, unknown> = isPlainObject(rawConfig)
      ? { ...rawConfig, provider_key: 'at_money' }
      : {};
    const parsed = atMoneyConfigSchema.safeParse(candidate);

    const missingKeys = new Set<string>();
    const errors: ConfigValidationErrorDetail[] = [];

    if (!parsed.success) {
      const mapped = mapZodIssuesToValidation(parsed.error.issues, AT_MONEY_FIELD_KEY_MAP);
      for (const k of mapped.missingKeys) missingKeys.add(k);
      errors.push(...mapped.errors);
    }

    const callbackCandidate = normalizeString(candidate.callback_url);
    if (callbackCandidate) {
      const cbErr = validateCallbackUrlForEnv(
        callbackCandidate,
        nodeEnv,
        AT_MONEY_FIELD_KEY_MAP.callback_url,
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
        AT_MONEY_FIELD_KEY_MAP.base_url,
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

  private resolveRuntime(ctx: PaymentProviderContext): ResolvedAtMoneyRuntime {
    const nodeEnv = resolveNodeEnv(ctx);
    const envMap = normalizeEnvMap(ctx.env as Record<string, unknown> | undefined);
    const schoolConfig = resolveSchoolConfig(ctx, this.providerKey);
    const pub = isPlainObject(schoolConfig?.config_public) ? schoolConfig.config_public : {};
    const sec = isPlainObject(schoolConfig?.secrets) ? schoolConfig.secrets : {};

    const isEnabled = schoolConfig ? schoolConfig.is_enabled : true;

    const environmentRaw =
      normalizeString(pub.environment) ??
      envMap.AT_MONEY_ENV ??
      (schoolConfig?.mode === 'live' ? 'production' : 'sandbox');
    const environment: 'sandbox' | 'production' =
      environmentRaw === 'production' ? 'production' : 'sandbox';

    const merchantId = normalizeString(pub.merchant_id) ?? envMap.AT_MONEY_MERCHANT_ID;
    const apiKey = normalizeString(sec.api_key) ?? envMap.AT_MONEY_API_KEY;
    const apiSecret = normalizeString(sec.api_secret) ?? envMap.AT_MONEY_API_SECRET;
    const callbackUrl = normalizeString(pub.callback_url) ?? envMap.AT_MONEY_CALLBACK_URL;
    const defaultBaseUrl =
      environment === 'production' ? PRODUCTION_AT_MONEY_BASE_URL : SANDBOX_AT_MONEY_BASE_URL;
    const baseUrl = normalizeString(pub.base_url) ?? envMap.AT_MONEY_BASE_URL ?? defaultBaseUrl;

    const validation = this.validateConfig(
      {
        provider_key: 'at_money',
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
        ? 'AT Money configuration is valid'
        : !runtime.isEnabled
          ? 'AT Money is disabled for this school'
          : (runtime.errors[0]?.reason ?? 'AT Money credentials are not configured'),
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
      `${runtime.baseUrl}/collections/initialize`,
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
      const upstreamMsg = normalizeString(res.body?.message) ?? `AT Money HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `AT Money initialization failed: ${upstreamMsg}`,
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
      `${runtime.baseUrl}/collections/status/${encodeURIComponent(trimmedRef)}`,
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
      const upstreamMsg = normalizeString(res.body?.message) ?? `AT Money HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `AT Money verification failed: ${upstreamMsg}`,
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
      headerCandidates: ['x-at-signature', 'x-webhook-signature', 'x-signature'],
      rawBody,
      secret,
      algorithm: 'sha256',
    });
  }
}
