import {
  AppError,
  type CurrencyCode,
  DEFAULT_CURRENCY,
  ProviderNotConfiguredError,
  SUPPORTED_CURRENCIES,
  ValidationError,
} from '@school360/shared';
import { emailSchema, paystackConfigSchema } from '@school360/validation';
import {
  DEFAULT_PAYMENT_TIMEOUT_MS,
  executeJsonRequest,
  fromMinorUnits,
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
  PaystackConfigInput,
  VerifyPaymentResult,
  WebhookHeaders,
  WebhookRawBody,
  WebhookVerificationResult,
} from '../types';

const DEFAULT_PAYSTACK_BASE_URL = 'https://api.paystack.co';

const PAYSTACK_FIELD_KEY_MAP: Record<string, string> = {
  public_key: 'PAYSTACK_PUBLIC_KEY',
  secret_key: 'PAYSTACK_SECRET_KEY',
  webhook_secret: 'PAYSTACK_WEBHOOK_SECRET',
  callback_url: 'PAYSTACK_CALLBACK_URL',
  base_url: 'PAYSTACK_BASE_URL',
  mode: 'mode',
};

interface ResolvedPaystackRuntime {
  configured: boolean;
  isEnabled: boolean;
  mode: 'test' | 'live';
  baseUrl: string;
  config: PaystackConfigInput | null;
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

export class PaystackPaymentProvider implements PaymentProvider<PaystackConfigInput> {
  readonly providerKey = 'paystack' as const;
  readonly category = 'gateway' as const;
  readonly displayName = 'Paystack';

  validateConfig(
    rawConfig: unknown,
    options?: { nodeEnv?: NodeEnvMode },
  ): ConfigValidationResult<PaystackConfigInput> {
    const nodeEnv = options?.nodeEnv ?? 'development';
    const candidate: Record<string, unknown> = isPlainObject(rawConfig)
      ? { ...rawConfig, provider_key: 'paystack' }
      : {};
    const parsed = paystackConfigSchema.safeParse(candidate);

    const missingKeys = new Set<string>();
    const errors: ConfigValidationErrorDetail[] = [];

    if (!parsed.success) {
      const mapped = mapZodIssuesToValidation(parsed.error.issues, PAYSTACK_FIELD_KEY_MAP);
      for (const k of mapped.missingKeys) missingKeys.add(k);
      errors.push(...mapped.errors);
    }

    const callbackCandidate = normalizeString(candidate.callback_url);
    if (callbackCandidate) {
      const cbErr = validateCallbackUrlForEnv(
        callbackCandidate,
        nodeEnv,
        PAYSTACK_FIELD_KEY_MAP.callback_url,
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
        PAYSTACK_FIELD_KEY_MAP.base_url,
      );
      if (baseErr) {
        missingKeys.add(baseErr.field);
        errors.push(baseErr);
      }
    }

    if (parsed.success) {
      if (parsed.data.mode === 'live' && parsed.data.secret_key.startsWith('sk_test_')) {
        missingKeys.add('PAYSTACK_SECRET_KEY');
        errors.push({
          field: 'PAYSTACK_SECRET_KEY',
          reason: 'Live mode requires an sk_live_ secret key',
        });
      }
      if (parsed.data.mode === 'test' && parsed.data.secret_key.startsWith('sk_live_')) {
        missingKeys.add('PAYSTACK_SECRET_KEY');
        errors.push({
          field: 'PAYSTACK_SECRET_KEY',
          reason: 'Test mode requires an sk_test_ secret key',
        });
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

  private resolveRuntime(ctx: PaymentProviderContext): ResolvedPaystackRuntime {
    const nodeEnv = resolveNodeEnv(ctx);
    const envMap = normalizeEnvMap(ctx.env as Record<string, unknown> | undefined);
    const schoolConfig = resolveSchoolConfig(ctx, this.providerKey);
    const pub = isPlainObject(schoolConfig?.config_public) ? schoolConfig.config_public : {};
    const sec = isPlainObject(schoolConfig?.secrets) ? schoolConfig.secrets : {};

    const isEnabled = schoolConfig ? schoolConfig.is_enabled : true;

    const publicKey = normalizeString(pub.public_key) ?? envMap.PAYSTACK_PUBLIC_KEY;
    const secretKey = normalizeString(sec.secret_key) ?? envMap.PAYSTACK_SECRET_KEY;
    const webhookSecret = normalizeString(sec.webhook_secret) ?? envMap.PAYSTACK_WEBHOOK_SECRET;
    const callbackUrl = normalizeString(pub.callback_url) ?? envMap.PAYSTACK_CALLBACK_URL;
    const baseUrl =
      normalizeString(pub.base_url) ?? envMap.PAYSTACK_BASE_URL ?? DEFAULT_PAYSTACK_BASE_URL;

    const inferredMode: 'test' | 'live' =
      schoolConfig?.mode ??
      (pub.mode === 'live' || pub.mode === 'test'
        ? pub.mode
        : secretKey?.startsWith('sk_live_')
          ? 'live'
          : 'test');

    const validation = this.validateConfig(
      {
        provider_key: 'paystack',
        public_key: publicKey,
        secret_key: secretKey,
        webhook_secret: webhookSecret,
        callback_url: callbackUrl,
        base_url: baseUrl,
        mode: inferredMode,
      },
      { nodeEnv },
    );

    const missingKeys = [...validation.missingKeys];
    if (!isEnabled && !missingKeys.includes('is_enabled')) {
      missingKeys.unshift('is_enabled');
    }

    const publicConfig: Record<string, unknown> = {
      mode: inferredMode,
      base_url: baseUrl,
      ...(callbackUrl ? { callback_url: callbackUrl } : {}),
    };

    if (!isEnabled || !validation.valid) {
      return {
        configured: false,
        isEnabled,
        mode: inferredMode,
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
      mode: validation.config.mode,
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
        ? 'Paystack configuration is valid'
        : !runtime.isEnabled
          ? 'Paystack is disabled for this school'
          : (runtime.errors[0]?.reason ?? 'Paystack credentials are not configured'),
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

    const emailCheck = emailSchema.safeParse(input.payerEmail);
    if (!emailCheck.success) {
      throw new ValidationError('Paystack requires a valid payerEmail', [
        {
          field: 'payerEmail',
          reason: emailCheck.error.issues[0]?.message ?? 'Valid email is required',
        },
      ]);
    }

    const callbackUrl = normalizeString(input.callbackUrl) ?? runtime.config.callback_url;
    const fetchFn = resolveFetch(ctx);
    const res = await executeJsonRequest(
      fetchFn,
      `${runtime.baseUrl}/transaction/initialize`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${runtime.config.secret_key}`,
          'Content-Type': 'application/json',
          ...(input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          email: emailCheck.data,
          amount: String(common.amountMinorUnits),
          currency: common.currency,
          reference: common.reference,
          ...(callbackUrl ? { callback_url: callbackUrl } : {}),
          ...(input.metadata ? { metadata: input.metadata } : {}),
        }),
      },
      ctx.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS,
    );

    if (!res.ok || !res.body || res.body.status !== true || !isPlainObject(res.body.data)) {
      const upstreamMsg = normalizeString(res.body?.message) ?? `Paystack HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `Paystack initialization failed: ${upstreamMsg}`,
      });
    }

    const data = res.body.data;
    const authorizationUrl = normalizeString(data.authorization_url);
    const accessCode = normalizeString(data.access_code) ?? null;
    const externalReference = normalizeString(data.reference) ?? common.reference;

    if (!authorizationUrl) {
      throw new AppError({
        code: 'ERR_BAD_REQUEST',
        statusCode: 502,
        message: 'Paystack response did not include an authorization_url',
      });
    }

    return {
      providerKey: this.providerKey,
      category: this.category,
      reference: common.reference,
      externalReference,
      status: 'initialized',
      amount: common.amount,
      currency: common.currency,
      amountMinorUnits: common.amountMinorUnits,
      authorizationUrl,
      accessCode,
      rawProviderStatus: 'initialized',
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
      `${runtime.baseUrl}/transaction/verify/${encodeURIComponent(trimmedRef)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${runtime.config.secret_key}`,
        },
      },
      ctx.timeoutMs ?? DEFAULT_PAYMENT_TIMEOUT_MS,
    );

    if (!res.ok || !res.body || res.body.status !== true || !isPlainObject(res.body.data)) {
      const upstreamMsg = normalizeString(res.body?.message) ?? `Paystack HTTP ${res.status}`;
      throw new AppError({
        code: res.status === 401 ? 'ERR_PROVIDER_NOT_CONFIGURED' : 'ERR_BAD_REQUEST',
        statusCode: res.status === 401 ? 503 : 502,
        message: `Paystack verification failed: ${upstreamMsg}`,
      });
    }

    const data = res.body.data;
    const rawStatus = (normalizeString(data.status) ?? 'failed').toLowerCase();
    const currency = parseOptionalCurrency(data.currency) ?? DEFAULT_CURRENCY;
    const minorAmount = typeof data.amount === 'number' && Number.isFinite(data.amount) ? data.amount : null;
    const amount = minorAmount !== null ? fromMinorUnits(minorAmount, currency) : null;

    let status: VerifyPaymentResult['status'] = 'failed';
    let verified = false;
    if (rawStatus === 'success') {
      status = 'succeeded';
      verified = true;
    } else if (rawStatus === 'ongoing' || rawStatus === 'pending' || rawStatus === 'queued') {
      status = 'pending';
    } else if (rawStatus === 'abandoned') {
      status = 'cancelled';
    }

    return {
      providerKey: this.providerKey,
      reference: trimmedRef,
      externalReference: normalizeString(data.reference) ?? trimmedRef,
      status,
      verified,
      amount,
      currency,
      paidAt: verified ? (normalizeString(data.paid_at) ?? null) : null,
      failureReason: verified ? null : (normalizeString(data.gateway_response) ?? null),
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
      headerCandidates: ['x-paystack-signature'],
      rawBody,
      secret,
      algorithm: 'sha512',
    });
  }
}
