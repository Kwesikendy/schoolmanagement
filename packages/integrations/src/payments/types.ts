import type { ProviderHealthStatus } from '@school360/api-contracts';
import type { CurrencyCode, PaymentProviderKey } from '@school360/shared';
import type {
  ServerEnv,
  atMoneyConfigSchema,
  bankTransferConfigSchema,
  manualPaymentConfigSchema,
  mtnMomoConfigSchema,
  paystackConfigSchema,
  telecelCashConfigSchema,
} from '@school360/validation';
import type { z } from 'zod';
import type {
  ConfigValidationErrorDetail,
  ConfigValidationResult,
  FetchLike,
  NodeEnvMode,
} from '../common';

export type {
  ConfigValidationErrorDetail,
  ConfigValidationResult,
  FetchLike,
  NodeEnvMode,
};

export type PaystackConfigInput = z.infer<typeof paystackConfigSchema>;
export type MtnMomoConfigInput = z.infer<typeof mtnMomoConfigSchema>;
export type TelecelCashConfigInput = z.infer<typeof telecelCashConfigSchema>;
export type AtMoneyConfigInput = z.infer<typeof atMoneyConfigSchema>;
export type BankTransferConfigInput = z.infer<typeof bankTransferConfigSchema>;
export type ManualPaymentConfigInput = z.infer<typeof manualPaymentConfigSchema>;

export type PaymentProviderCategory = 'gateway' | 'mobile_money' | 'offline_verified';

export type PaymentTransactionStatus =
  | 'initialized'
  | 'pending'
  | 'pending_verification'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export type ManualPaymentMethod = 'cash' | 'cheque' | 'pos_slip' | 'other';

export type PaymentProviderValidatedConfig =
  | PaystackConfigInput
  | MtnMomoConfigInput
  | TelecelCashConfigInput
  | AtMoneyConfigInput
  | BankTransferConfigInput
  | ManualPaymentConfigInput;

export interface SchoolPaymentConfigRecord {
  provider_key: PaymentProviderKey;
  display_name?: string;
  is_enabled: boolean;
  mode?: 'test' | 'live';
  config_public?: Record<string, unknown>;
  /** Server-only resolved secrets override; never exposed in publicConfig. */
  secrets?: Record<string, unknown>;
  supported_currencies?: readonly string[];
}

export interface PaymentProviderContext {
  schoolId: string;
  actorId?: string | null;
  requestId?: string;
  /**
   * Optional env map (defaults to process.env when omitted).
   * Passing `{}` isolates tests completely from process.env.
   */
  env?: Partial<ServerEnv> | Record<string, string | undefined>;
  schoolConfig?: SchoolPaymentConfigRecord | null;
  schoolConfigs?: Partial<Record<PaymentProviderKey, SchoolPaymentConfigRecord>>;
  fetchFn?: FetchLike;
  nodeEnv?: NodeEnvMode;
  timeoutMs?: number;
}

export interface PaymentProviderHealthResult {
  providerKey: PaymentProviderKey;
  category: PaymentProviderCategory;
  displayName: string;
  configured: boolean;
  status: ProviderHealthStatus;
  missingKeys: string[];
  mode?: 'test' | 'live';
  checkedAt: string;
  message?: string;
  publicConfig: Record<string, unknown>;
}

export interface InitializePaymentInput {
  reference: string;
  amount: number | string;
  currency?: CurrencyCode;
  payerEmail?: string;
  payerPhone?: string;
  payerName?: string;
  studentId?: string;
  invoiceId?: string;
  description?: string;
  callbackUrl?: string;
  idempotencyKey?: string;
  manualMethod?: ManualPaymentMethod;
  manualReceiptNumber?: string;
  bankDepositReference?: string;
  metadata?: Record<string, unknown>;
}

export interface OfflinePaymentInstructions {
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  branch?: string;
  swiftCode?: string;
  instructions?: string;
  allowedMethods?: ManualPaymentMethod[];
  requireReceiptNumber?: boolean;
  requireVerification?: boolean;
}

export interface InitializePaymentResult {
  providerKey: PaymentProviderKey;
  category: PaymentProviderCategory;
  reference: string;
  externalReference: string | null;
  status: PaymentTransactionStatus;
  amount: number;
  currency: CurrencyCode;
  amountMinorUnits: number;
  authorizationUrl?: string | null;
  accessCode?: string | null;
  offlineState?: 'recorded_offline';
  instructions?: OfflinePaymentInstructions;
  rawProviderStatus?: string;
  initializedAt: string;
}

export interface VerifyPaymentResult {
  providerKey: PaymentProviderKey;
  reference: string;
  externalReference: string | null;
  status: PaymentTransactionStatus;
  verified: boolean;
  amount: number | null;
  currency: CurrencyCode | null;
  paidAt: string | null;
  offlineState?: 'recorded_offline';
  failureReason?: string | null;
  rawProviderStatus?: string;
  checkedAt: string;
}

export type WebhookHeaders = Headers | Record<string, string | string[] | undefined>;
export type WebhookRawBody = string | Uint8Array | Buffer;

export interface WebhookVerificationResult {
  valid: boolean;
  providerKey: PaymentProviderKey;
  signatureHeader: string | null;
  reason?: string;
}

export interface PaymentProvider<TConfig = PaymentProviderValidatedConfig> {
  readonly providerKey: PaymentProviderKey;
  readonly category: PaymentProviderCategory;
  readonly displayName: string;
  validateConfig(
    rawConfig: unknown,
    options?: { nodeEnv?: NodeEnvMode },
  ): ConfigValidationResult<TConfig>;
  healthCheck(ctx: PaymentProviderContext): Promise<PaymentProviderHealthResult>;
  initializePayment(
    ctx: PaymentProviderContext,
    input: InitializePaymentInput,
  ): Promise<InitializePaymentResult>;
  verifyPayment(ctx: PaymentProviderContext, reference: string): Promise<VerifyPaymentResult>;
  verifyWebhookSignature(
    headers: WebhookHeaders,
    rawBody: WebhookRawBody,
    secret: string,
  ): WebhookVerificationResult;
}
