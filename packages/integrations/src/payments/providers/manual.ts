import { ProviderNotConfiguredError, ValidationError } from '@school360/shared';
import { manualPaymentConfigSchema } from '@school360/validation';
import {
  isPlainObject,
  mapZodIssuesToValidation,
  normalizeString,
  resolveNodeEnv,
  resolveSchoolConfig,
  validateCommonPaymentInput,
  validateReferenceParam,
} from '../config';
import type {
  ConfigValidationErrorDetail,
  ConfigValidationResult,
  InitializePaymentInput,
  InitializePaymentResult,
  ManualPaymentConfigInput,
  NodeEnvMode,
  PaymentProvider,
  PaymentProviderContext,
  PaymentProviderHealthResult,
  VerifyPaymentResult,
  WebhookHeaders,
  WebhookRawBody,
  WebhookVerificationResult,
} from '../types';

interface ResolvedManualRuntime {
  configured: boolean;
  isEnabled: boolean;
  config: ManualPaymentConfigInput | null;
  missingKeys: string[];
  errors: ConfigValidationErrorDetail[];
  publicConfig: Record<string, unknown>;
}

export class ManualPaymentProvider implements PaymentProvider<ManualPaymentConfigInput> {
  readonly providerKey = 'manual' as const;
  readonly category = 'offline_verified' as const;
  readonly displayName = 'Manual / Cash / Cheque';

  validateConfig(
    rawConfig: unknown,
    _options?: { nodeEnv?: NodeEnvMode },
  ): ConfigValidationResult<ManualPaymentConfigInput> {
    const candidate: Record<string, unknown> = isPlainObject(rawConfig)
      ? { ...rawConfig, provider_key: 'manual' }
      : {};
    const parsed = manualPaymentConfigSchema.safeParse(candidate);

    if (!parsed.success) {
      const mapped = mapZodIssuesToValidation(parsed.error.issues);
      return {
        valid: false,
        config: null,
        missingKeys: mapped.missingKeys,
        errors: mapped.errors,
      };
    }

    return {
      valid: true,
      config: parsed.data,
      missingKeys: [],
      errors: [],
    };
  }

  private resolveRuntime(ctx: PaymentProviderContext): ResolvedManualRuntime {
    const schoolConfig = resolveSchoolConfig(ctx, this.providerKey);
    if (!schoolConfig || !schoolConfig.is_enabled) {
      return {
        configured: false,
        isEnabled: false,
        config: null,
        missingKeys: ['is_enabled'],
        errors: [{ field: 'is_enabled', reason: 'Manual payment recording is disabled' }],
        publicConfig: {},
      };
    }

    const pub = isPlainObject(schoolConfig.config_public) ? schoolConfig.config_public : {};
    const validation = this.validateConfig({
      ...pub,
      provider_key: 'manual',
      is_enabled: schoolConfig.is_enabled,
    });

    if (!validation.valid) {
      return {
        configured: false,
        isEnabled: true,
        config: null,
        missingKeys: validation.missingKeys,
        errors: validation.errors,
        publicConfig: {},
      };
    }

    return {
      configured: true,
      isEnabled: true,
      config: validation.config,
      missingKeys: [],
      errors: [],
      publicConfig: {
        require_receipt_number: validation.config.require_receipt_number,
        require_verification: validation.config.require_verification,
        allowed_methods: validation.config.allowed_methods,
      },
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
      mode: 'live',
      checkedAt: new Date().toISOString(),
      message: runtime.configured
        ? 'Manual payment recording is enabled'
        : 'Manual payment recording is not enabled for this school',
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

    const method = input.manualMethod ?? runtime.config.allowed_methods[0] ?? 'cash';
    if (!runtime.config.allowed_methods.includes(method)) {
      throw new ValidationError(`Manual payment method "${method}" is not allowed`, [
        {
          field: 'manualMethod',
          reason: `Allowed methods: ${runtime.config.allowed_methods.join(', ')}`,
        },
      ]);
    }

    const receiptNumber = normalizeString(input.manualReceiptNumber);
    if (runtime.config.require_receipt_number && !receiptNumber) {
      throw new ValidationError('Manual payment requires a receipt number', [
        { field: 'manualReceiptNumber', reason: 'Receipt number is required by school policy' },
      ]);
    }

    return {
      providerKey: this.providerKey,
      category: this.category,
      reference: common.reference,
      externalReference: receiptNumber ?? null,
      status: 'pending_verification',
      amount: common.amount,
      currency: common.currency,
      amountMinorUnits: common.amountMinorUnits,
      offlineState: 'recorded_offline',
      instructions: {
        allowedMethods: runtime.config.allowed_methods,
        requireReceiptNumber: runtime.config.require_receipt_number,
        requireVerification: runtime.config.require_verification,
      },
      rawProviderStatus: 'PENDING_VERIFICATION',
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
    return {
      providerKey: this.providerKey,
      reference: trimmedRef,
      externalReference: null,
      status: 'pending_verification',
      verified: false,
      amount: null,
      currency: null,
      paidAt: null,
      offlineState: 'recorded_offline',
      failureReason: null,
      rawProviderStatus: 'PENDING_VERIFICATION',
      checkedAt: new Date().toISOString(),
    };
  }

  verifyWebhookSignature(
    _headers: WebhookHeaders,
    _rawBody: WebhookRawBody,
    _secret: string,
  ): WebhookVerificationResult {
    return {
      valid: false,
      providerKey: this.providerKey,
      signatureHeader: null,
      reason: 'Offline providers do not support webhooks',
    };
  }
}
