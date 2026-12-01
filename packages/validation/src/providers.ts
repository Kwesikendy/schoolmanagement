import { z } from 'zod';
import { emailSchema, uuidSchema } from './common';

export const httpCallbackUrlSchema = z
  .string()
  .trim()
  .url('Callback URL must be a valid URL')
  .refine(
    (value) => {
      try {
        const protocol = new URL(value).protocol;
        return protocol === 'http:' || protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Callback URL must use http: or https: protocol' },
  );

export const paystackConfigSchema = z.object({
  provider_key: z.literal('paystack'),
  public_key: z.string().trim().startsWith('pk_', 'Paystack public key must start with pk_'),
  secret_key: z.string().trim().startsWith('sk_', 'Paystack secret key must start with sk_'),
  webhook_secret: z.string().trim().min(16).optional(),
  mode: z.enum(['test', 'live']),
  callback_url: httpCallbackUrlSchema.optional(),
});

export const mtnMomoConfigSchema = z.object({
  provider_key: z.literal('mtn_momo'),
  api_user: uuidSchema,
  api_key: z.string().trim().min(16),
  subscription_key: z.string().trim().min(16),
  environment: z.enum(['sandbox', 'production']),
  callback_url: httpCallbackUrlSchema.optional(),
});

export const telecelCashConfigSchema = z.object({
  provider_key: z.literal('telecel_cash'),
  merchant_id: z.string().trim().min(4),
  api_key: z.string().trim().min(16),
  api_secret: z.string().trim().min(16),
  callback_url: httpCallbackUrlSchema,
  environment: z.enum(['sandbox', 'production']).default('sandbox'),
});

export const atMoneyConfigSchema = z.object({
  provider_key: z.literal('at_money'),
  merchant_id: z.string().trim().min(4),
  api_key: z.string().trim().min(16),
  api_secret: z.string().trim().min(16),
  callback_url: httpCallbackUrlSchema,
  environment: z.enum(['sandbox', 'production']).default('sandbox'),
});

export const bankTransferConfigSchema = z.object({
  provider_key: z.literal('bank_transfer'),
  bank_name: z.string().trim().min(2).max(120),
  account_name: z.string().trim().min(2).max(120),
  account_number: z.string().trim().min(6).max(34),
  branch: z.string().trim().min(2).max(100),
  swift_code: z.string().trim().max(16).optional(),
  instructions: z.string().trim().max(500).optional(),
});

export const manualPaymentConfigSchema = z.object({
  provider_key: z.literal('manual'),
  is_enabled: z.boolean(),
  require_receipt_number: z.boolean().default(true),
  require_verification: z.boolean().default(true),
  allowed_methods: z
    .array(z.enum(['cash', 'cheque', 'pos_slip', 'other']))
    .min(1)
    .default(['cash']),
});

export const paymentProviderConfigSchema = z.discriminatedUnion('provider_key', [
  paystackConfigSchema,
  mtnMomoConfigSchema,
  telecelCashConfigSchema,
  atMoneyConfigSchema,
  bankTransferConfigSchema,
  manualPaymentConfigSchema,
]);

export type PaymentProviderConfigInput = z.infer<typeof paymentProviderConfigSchema>;

export const resendEmailConfigSchema = z.object({
  provider_key: z.literal('resend'),
  api_key: z.string().trim().startsWith('re_', 'Resend API key must start with re_'),
  from_address: emailSchema,
  from_name: z.string().trim().min(1).max(80).default('MasterMade School360'),
});

export const smtpEmailConfigSchema = z.object({
  provider_key: z.literal('smtp'),
  host: z.string().trim().min(2),
  port: z.coerce.number().int().min(1).max(65535),
  user: z.string().trim().min(1),
  pass: z.string().min(1),
  secure: z.boolean().default(true),
  from_address: emailSchema,
  from_name: z.string().trim().min(1).max(80).optional(),
});

export const hubtelSmsConfigSchema = z.object({
  provider_key: z.literal('hubtel_sms'),
  client_id: z.string().trim().min(4),
  client_secret: z.string().trim().min(8),
  sender_id: z.string().trim().min(3).max(11),
});

export const arkeselSmsConfigSchema = z.object({
  provider_key: z.literal('arkesel_sms'),
  api_key: z.string().trim().min(8),
  sender_id: z.string().trim().min(3).max(11),
});

export const whatsappConfigSchema = z.object({
  provider_key: z.literal('meta_whatsapp'),
  access_token: z.string().trim().min(20),
  phone_number_id: z.string().trim().min(5),
  business_account_id: z.string().trim().min(5).optional(),
  verify_token: z.string().trim().min(8).optional(),
});

export const pushFcmConfigSchema = z.object({
  provider_key: z.literal('fcm_push'),
  project_id: z.string().trim().min(2),
  client_email: emailSchema,
  private_key: z.string().includes('PRIVATE KEY'),
});

export const inAppNotificationConfigSchema = z.object({
  provider_key: z.literal('db_in_app'),
  is_enabled: z.boolean().default(true),
});

export const notificationProviderConfigSchema = z.discriminatedUnion('provider_key', [
  resendEmailConfigSchema,
  smtpEmailConfigSchema,
  hubtelSmsConfigSchema,
  arkeselSmsConfigSchema,
  whatsappConfigSchema,
  pushFcmConfigSchema,
  inAppNotificationConfigSchema,
]);

export type NotificationProviderConfigInput = z.infer<typeof notificationProviderConfigSchema>;

export const providerConfigSchema = z.union([
  paymentProviderConfigSchema,
  notificationProviderConfigSchema,
]);

export const providerHealthParamsSchema = z.object({
  type: z.enum(['payment', 'notification']),
  key: z.string().trim().min(2).max(40),
});

export type ProviderHealthParamsInput = z.infer<typeof providerHealthParamsSchema>;
