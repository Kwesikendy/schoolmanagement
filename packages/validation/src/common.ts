import { z } from 'zod';
import {
  GHANA_CARD_REGEX,
  GHANA_NHIS_REGEX,
  GHANA_POST_GPS_REGEX,
  GHANA_SSNIT_REGEX,
  GHANA_TIN_REGEX,
  HEX_COLOR_REGEX,
  SUPPORTED_CURRENCIES,
  ValidationError,
  normalizeGhanaPhone,
} from '@school360/shared';

export const uuidSchema = z.string().uuid('Invalid UUID');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email must not exceed 254 characters');

export const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, 'Must be a 6-digit hex color (e.g. #0F172A)');

export const ghanaPhoneSchema = z.string().transform((val, ctx) => {
  try {
    return normalizeGhanaPhone(val);
  } catch (err) {
    const message =
      err instanceof ValidationError
        ? err.message
        : 'Phone number must be a valid Ghana number (+233XXXXXXXXX)';
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message,
    });
    return z.NEVER;
  }
});

export const optionalGhanaPhoneSchema = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
  ghanaPhoneSchema.nullish(),
);

export const ghanaCardSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(GHANA_CARD_REGEX, 'Ghana Card must match GHA-123456789-0');

export const nhisNumberSchema = z
  .string()
  .trim()
  .regex(GHANA_NHIS_REGEX, 'NHIS number must be 8 to 10 digits');

export const ssnitNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(GHANA_SSNIT_REGEX, 'Invalid SSNIT number format');

export const tinNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(GHANA_TIN_REGEX, 'TIN must match P0012345678 or C0012345678');

export const ghanaPostGpsSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(GHANA_POST_GPS_REGEX, 'GhanaPost GPS must match e.g. GA-183-8164');

function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maxDay = daysInMonth[month - 1];
  return maxDay !== undefined && day <= maxDay;
}

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format')
  .refine(isValidIsoCalendarDate, 'Date must be a valid calendar date');

export const isoTimestampSchema = z
  .string()
  .datetime({ offset: true, message: 'Must be an ISO-8601 UTC timestamp' });

export const currencyCodeSchema = z.enum(SUPPORTED_CURRENCIES);

const MAX_MONEY_AMOUNT = 999_999_999_999.99;

export const positiveMoneyAmountSchema = z
  .union([z.number(), z.string().trim()])
  .transform((val, ctx) => {
    if (typeof val === 'string') {
      if (!/^\d+(?:\.\d{1,2})?$/.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Amount must be a positive number with at most 2 decimal places',
        });
        return z.NEVER;
      }
      const parsed = Number(val);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Amount must be greater than zero',
        });
        return z.NEVER;
      }
      if (parsed > MAX_MONEY_AMOUNT) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Amount must not exceed 999,999,999,999.99',
        });
        return z.NEVER;
      }
      return Number(parsed.toFixed(2));
    }

    if (!Number.isFinite(val) || val <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Amount must be greater than zero',
      });
      return z.NEVER;
    }
    if (val > MAX_MONEY_AMOUNT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Amount must not exceed 999,999,999,999.99',
      });
      return z.NEVER;
    }
    const rounded = Math.round(val * 100) / 100;
    if (Math.abs(val - rounded) > 1e-6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Amount must have at most 2 decimal places',
      });
      return z.NEVER;
    }
    if (rounded <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Amount must be greater than zero',
      });
      return z.NEVER;
    }
    return rounded;
  });

export const passwordStrengthSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Must include an uppercase letter')
  .regex(/[a-z]/, 'Must include a lowercase letter')
  .regex(/\d/, 'Must include a digit');

export function optionalNullablePattern<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    schema.nullish(),
  );
}
