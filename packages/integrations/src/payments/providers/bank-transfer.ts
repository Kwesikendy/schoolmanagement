import { ProviderNotConfiguredError } from '@school360/shared';
import { bankTransferConfigSchema } from '@school360/validation';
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
  BankTransferConfigInput,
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

interface ResolvedBankTransferRuntime {
  configured: boolean;
  isEnabled: boolean;
  config: BankTransferConfigInput | null;
  missingKeys: string[];
  errors: ConfigValidationErrorDetail[];
  publicConfig: Record<string, unknown>;
}

export class BankTransferPaymentProvider implements PaymentProvider<BankTransferConfigInput> {
  readonly providerKey = 'bank_transfer' as const;
  readonly category = 'offline_verified' as const;
  readonly displayName = 'Bank Transfer';

  validateConfig(
    rawConfig: unknown,
    _options?: { nodeEnv?: NodeEnvMode },
  ): ConfigValidationResult<BankTransferConfigInput> {
    const candidate = isPlainObject(rawConfig)
      ? { ...rawConfig, provider_key: 'bank_transfer' }
      : {};
    const parsed = bankTransferConfigSchema.safeParse(candidate);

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

  private resolveRuntime(ctx: PaymentProviderContext): ResolvedBankTransferRuntime {
    const schoolConfig = resolveSchoolConfig(ctx, this.providerKey);
    if (!schoolConfig || !schoolConfig.is_enabled) {
      const pub = isPlainObject(schoolConfig?.config_public) ? schoolConfig.config_public : {};
      const validation = this.validateConfig(pub);
      const missingKeys = ['is_enabled', ...validation.missingKeys.filter((k) => k !== 'is_enabled')];
      return {
        configured: false,
        isEnabled: false,
        config: null,
        missingKeys,
        errors: validation.errors,
        publicConfig: {},
      };
    }

    const pub = isPlainObject(schoolConfig.config_public) ? schoolConfig.config_public : {};
    const validation = this.validateConfig(pub);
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
        bank_name: validation.config.bank_name,
        account_name: validation.config.account_name,
        account_number: validation.config.account_number,
        branch: validation.config.branch,
        ...(validation.config.swift_code ? { swift_code: validation.config.swift_code } : {}),
        ...(validation.config.instructions ? { instructions: validation.config.instructions } : {}),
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
        ? 'Bank transfer account details configured'
        : !runtime.isEnabled
          ? 'Bank transfer is not enabled for this school'
          : (runtime.errors[0]?.reason ?? 'Bank transfer details are incomplete'),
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

    return {
      providerKey: this.providerKey,
      category: this.category,
      reference: common.reference,
      externalReference: normalizeString(input.bankDepositReference) ?? null,
      status: 'pending_verification',
      amount: common.amount,
      currency: common.currency,
      amountMinorUnits: common.amountMinorUnits,
      offlineState: 'recorded_offline',
      instructions: {
        bankName: runtime.config.bank_name,
        accountName: runtime.config.account_name,
        accountNumber: runtime.config.account_number,
        branch: runtime.config.branch,
        swiftCode: runtime.config.swift_code,
        instructions: runtime.config.instructions,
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
