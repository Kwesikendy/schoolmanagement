import { z } from 'zod';
import { type ErrorDetail, ValidationError } from '@school360/shared';
import { currencyCodeSchema, emailSchema } from './common';

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url('NEXT_PUBLIC_APP_URL must be a valid URL'),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default('MasterMade School360'),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url('NEXT_PUBLIC_SUPABASE_URL must be a valid URL'),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is required'),
  NEXT_PUBLIC_DEFAULT_LOCALE: z.string().min(2).default('en-GH'),
  NEXT_PUBLIC_DEFAULT_TIMEZONE: z.string().min(1).default('Africa/Accra'),
  NEXT_PUBLIC_DEFAULT_CURRENCY: currencyCodeSchema.default('GHS'),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export const serverEnvSchema = publicEnvSchema.extend({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  SUPABASE_JWT_SECRET: z.string().min(16).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_DATABASE_URL: z.string().min(1).optional(),
  LOCAL_SUPABASE_MODE: z.enum(['embedded', 'external']).optional(),
  ALLOWED_ORIGINS: z.string().default(''),
  APP_ENCRYPTION_KEY: z.string().min(32).optional(),
  RATE_LIMIT_DRIVER: z.enum(['memory', 'upstash']).default('memory'),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  PRIVACY_DPO_EMAIL: emailSchema.optional(),
  PRIVACY_DATA_RESIDENCY_REGION: z.string().min(2).optional(),

  // Payment provider credentials (all optional until configured)
  PAYSTACK_PUBLIC_KEY: z.string().optional(),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_WEBHOOK_SECRET: z.string().optional(),
  PAYSTACK_BASE_URL: z.string().url().optional(),
  MTN_MOMO_ENV: z.enum(['sandbox', 'production']).optional(),
  MTN_MOMO_API_USER: z.string().optional(),
  MTN_MOMO_API_KEY: z.string().optional(),
  MTN_MOMO_SUBSCRIPTION_KEY: z.string().optional(),
  MTN_MOMO_CALLBACK_URL: z.string().url().optional(),
  TELECEL_CASH_MERCHANT_ID: z.string().optional(),
  TELECEL_CASH_API_KEY: z.string().optional(),
  TELECEL_CASH_API_SECRET: z.string().optional(),
  TELECEL_CASH_CALLBACK_URL: z.string().url().optional(),
  AT_MONEY_MERCHANT_ID: z.string().optional(),
  AT_MONEY_API_KEY: z.string().optional(),
  AT_MONEY_API_SECRET: z.string().optional(),
  AT_MONEY_CALLBACK_URL: z.string().url().optional(),

  // Notification provider credentials (all optional until configured)
  EMAIL_PROVIDER: z.enum(['resend', 'smtp']).optional(),
  EMAIL_FROM_ADDRESS: emailSchema.optional(),
  EMAIL_FROM_NAME: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: z.string().optional(),
  SMS_PROVIDER: z.enum(['hubtel_sms', 'arkesel_sms']).optional(),
  HUBTEL_CLIENT_ID: z.string().optional(),
  HUBTEL_CLIENT_SECRET: z.string().optional(),
  HUBTEL_SENDER_ID: z.string().optional(),
  ARKESEL_API_KEY: z.string().optional(),
  ARKESEL_SENDER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  FCM_PROJECT_ID: z.string().optional(),
  FCM_CLIENT_EMAIL: emailSchema.optional(),
  FCM_PRIVATE_KEY: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function normalizeEmptyEnvStrings(
  raw: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const cleaned: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(raw)) {
    cleaned[key] = typeof value === 'string' && value.trim() === '' ? undefined : value;
  }
  return cleaned;
}

function mapZodIssues(issues: readonly z.ZodIssue[]): ErrorDetail[] {
  return issues.map((issue) => ({
    field: issue.path.join('.') || 'env',
    reason: issue.message,
  }));
}

export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const result = publicEnvSchema.safeParse(normalizeEmptyEnvStrings(raw));
  if (!result.success) {
    throw new ValidationError(
      'Invalid public environment configuration',
      mapZodIssues(result.error.issues),
    );
  }
  return result.data;
}

export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(normalizeEmptyEnvStrings(raw));
  if (!result.success) {
    throw new ValidationError(
      'Invalid server environment configuration',
      mapZodIssues(result.error.issues),
    );
  }
  return result.data;
}
