import { randomUUID } from 'node:crypto';
import {
  AppError,
  CURRENCY_METADATA,
  type CurrencyCode,
  DEFAULT_CURRENCY,
  ProviderNotConfiguredError,
  SUPPORTED_CURRENCIES,
  normalizeGhanaPhone,
} from '@school360/shared';
import { mtnMomoConfigSchema, uuidSchema } from '@school360/validation';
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
  MtnMomoConfigInput,
  NodeEnvMode,
  PaymentProvider,
  PaymentProviderContext,
  PaymentProviderHealthResult,
  VerifyPaymentResult,
  WebhookHeaders,
  WebhookRawBody,
  WebhookVerificationResult,
} from '../types';

const SANDBOX_MOMO_BASE_URL = 'https://sandbox.momodeveloper.mtn.com';
const PRODUCTION_MOMO_BASE_URL = 'https://momodeveloper.mtn.com';

const MTN_MOMO_FIELD_KEY_MAP: Record<string, string> = {
  api_user: 'MTN_MOMO_API_USER',
  api_key: 'MTN_MOMO_API_KEY',
  subscription_key: 'MTN_MOMO_SUBSCRIPTION_KEY',
  environment: 'MTN_MOMO_ENV',
  callback_url: 'MTN_MOMO_CALLBACK_URL',
  base_url: 'MTN_MOMO_BASE_URL',
};

interface ResolvedMtnMomoRuntime {
  configured: boolean;
  isEnabled: boolean;
  mode: 'test' | 'live';
  baseUrl: string;
  config: MtnMomoConfigInput | null;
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

export class MtnMomoPaymentProvider implements PaymentProvider<MtnMomoConfigInput> {
  readonly providerKey = 'mtn_momo' as const;
  readonly category = 'mobile_money' as const;
  readonly displayName = 'MTN Mobile Money';

  validateConfig(
    rawConfig: unknown,
    options?: { nodeEnv?: NodeEnvMode },
  ): ConfigValidationResult<MtnMomoConfigInput> {
    const nodeEnv = options?.nodeEnv ?? 'development';
    const candidate: Record<string, unknown> = isPlainObject(rawConfig)
      ? { ...rawConfig, provider_key: 'mtn_momo' }
      : {};
    const parsed = mtnMomoConfigSchema.safeParse(candidate);

    const missingKeys = new Set<string>();
    const errors: ConfigValidationErrorDetail[] = [];

    if (!parsed.success) {
      const mapped = mapZodIssuesToValidation(parsed.error.issues, MTN_MOMO_FIELD_KEY_MAP);
      for (const k of mapped.missingKeys) missingKeys.add(k);
      errors.push(...mapped.errors);
    }

    const callbackCandidate = normalizeString(candidate.callback_url);
    if (callbackCandidate) {
      const cbErr = validateCallbackUrlForEnv(
        callbackCandidate,
        nodeEnv,
        MTN_MOMO_FIELD_KEY_MAP.callback_url,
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
        MTN_MOMO_FIELD_KEY_MAP.base_url,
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

  private resolveRuntime(ctx: PaymentProviderContext): ResolvedMtnMomoRuntime {
    const nodeEnv = resolveNodeEnv(ctx);
    const envMap = normalizeEnvMap(ctx.env as Record<string, unknown> | undefined);
    const schoolConfig = resolveSchoolConfig(ctx, this.providerKey);
    const pub = isPlainObject(schoolConfig?.config_public) ? schoolConfig.config_public : {};
    const sec = isPlainObject(schoolConfig?.secrets) ? schoolConfig.secrets : {};

    const isEnabled = schoolConfig ? schoolConfig.is_enabled : true;

    const environmentRaw =
      normalizeString(pub.environment) ??
      envMap.MTN_MOMO_ENV ??
      (schoolConfig?.mode === 'live' ? 'production' : 'sandbox');
    const environment: 'sandbox' | 'production' =
      environmentRaw === 'production' ? 'production' : 'sandbox';

    const apiUser = normalizeString(pub.api_user) ?? envMap.MTN_MOMO_API_USER;
    const apiKey = normalizeString(sec.api_key) ?? envMap.MTN_MOMO_API_KEY;
    const subscriptionKey =
      normalizeString(sec.subscription_key) ?? envMap.MTN_MOMO_SUBSCRIPTION_KEY;
    const callbackUrl = normalizeString(pub.callback_url) ?? envMap.MTN_MOMO_CALLBACK_URL;
    const defaultBaseUrl =
      environment === 'production' ? PRODUCTION_MOMO_BASE_URL : SANDBOX_MOMO_BASE_URL;
    const baseUrl = normalizeString(pub.base_url) ?? envMap.MTN_MOMO_BASE_URL ?? defaultBaseUrl;

    const validation = this.validateConfig(
      {
        provider_key: 'mtn_momo',
        api_user: apiUser,
        api_key: apiKey,
        subscription_key: subscriptionKey,
        environment,
        callback_url: callbackUrl,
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

  private async fetchAccessToken(
    ctx: PaymentProviderContext,
    baseUrl: string,
    config: MtnMomoConfigInput,
  ): Promise<string> {
    const fetchFn = resolveFetch(ctx);
    const basicCreds = Buffer.from(`${config.api_user}:${config.api_key}`, 'utf8').toString('base64');
    const res = await executeJsonRequest(
      fetchFn,
      `${baseUrl}/collection/token/`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicCreds}`,
          'Ocp-Apim-Subscription-Key': config.subscription_key,
        },
      },
      ctx.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS,
    );

    const accessToken = normalizeString(res.body?.access_token);
    if (!res.ok || !accessToken) {
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `MTN MoMo token request failed (HTTP ${res.status})`,
      });
    }
    return accessToken;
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
        ? 'MTN MoMo configuration is valid'
        : !runtime.isEnabled
          ? 'MTN MoMo is disabled for this school'
          : (runtime.errors[0]?.reason ?? 'MTN MoMo credentials are not configured'),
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
    const momoRefId = uuidSchema.safeParse(common.reference).success
      ? common.reference
      : randomUUID();
    const decimals = CURRENCY_METADATA[common.currency].decimals;
    const callbackUrl = normalizeString(input.callbackUrl) ?? runtime.config.callback_url;

    const accessToken = await this.fetchAccessToken(ctx, runtime.baseUrl, runtime.config);
    const fetchFn = resolveFetch(ctx);
    const targetEnvironment =
      runtime.config.environment === 'production' ? 'mtnghana' : 'sandbox';

    const res = await executeJsonRequest(
      fetchFn,
      `${runtime.baseUrl}/collection/v1_0/requesttopay`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'X-Reference-Id': momoRefId,
          'X-Target-Environment': targetEnvironment,
          'Ocp-Apim-Subscription-Key': runtime.config.subscription_key,
          'Content-Type': 'application/json',
          ...(callbackUrl ? { 'X-Callback-Url': callbackUrl } : {}),
        },
        body: JSON.stringify({
          amount: common.amount.toFixed(decimals),
          currency: common.currency,
          externalId: common.reference,
          payer: {
            partyIdType: 'MSISDN',
            partyId: msisdn,
          },
          payerMessage: input.description ?? 'School fee payment',
          payeeNote: `Ref ${common.reference}`,
        }),
      },
      ctx.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS,
    );

    if (!res.ok) {
      const upstreamMsg = normalizeString(res.body?.message) ?? `MTN MoMo HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `MTN MoMo request-to-pay failed: ${upstreamMsg}`,
      });
    }

    return {
      providerKey: this.providerKey,
      category: this.category,
      reference: common.reference,
      externalReference: momoRefId,
      status: 'pending',
      amount: common.amount,
      currency: common.currency,
      amountMinorUnits: common.amountMinorUnits,
      rawProviderStatus: 'PENDING',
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
    const accessToken = await this.fetchAccessToken(ctx, runtime.baseUrl, runtime.config);
    const fetchFn = resolveFetch(ctx);
    const targetEnvironment =
      runtime.config.environment === 'production' ? 'mtnghana' : 'sandbox';

    const res = await executeJsonRequest(
      fetchFn,
      `${runtime.baseUrl}/collection/v1_0/requesttopay/${encodeURIComponent(trimmedRef)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'X-Target-Environment': targetEnvironment,
          'Ocp-Apim-Subscription-Key': runtime.config.subscription_key,
        },
      },
      ctx.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS,
    );

    if (!res.ok || !res.body) {
      const upstreamMsg = normalizeString(res.body?.message) ?? `MTN MoMo HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `MTN MoMo verification failed: ${upstreamMsg}`,
      });
    }

    const rawStatus = (normalizeString(res.body.status) ?? 'FAILED').toUpperCase();
    const parsedCurrency = parseOptionalCurrency(res.body.currency) ?? DEFAULT_CURRENCY;
    const rawAmount = res.body.amount !== undefined ? Number(res.body.amount) : Number.NaN;
    const amount = Number.isFinite(rawAmount) ? rawAmount : null;

    let status: VerifyPaymentResult['status'] = 'failed';
    let verified = false;
    if (rawStatus === 'SUCCESSFUL') {
      status = 'succeeded';
      verified = true;
    } else if (rawStatus === 'PENDING') {
      status = 'pending';
    }

    return {
      providerKey: this.providerKey,
      reference: trimmedRef,
      externalReference: normalizeString(res.body.financialTransactionId) ?? trimmedRef,
      status,
      verified,
      amount,
      currency: amount !== null ? parsedCurrency : null,
      paidAt: verified ? new Date().toISOString() : null,
      failureReason: verified ? null : (normalizeString(res.body.reason) ?? null),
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
      headerCandidates: ['x-momo-signature', 'x-callback-signature', 'x-signature'],
      rawBody,
      secret,
      algorithm: 'sha256',
    });
  }
}
