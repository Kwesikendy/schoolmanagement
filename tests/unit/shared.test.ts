import { describe, expect, it } from 'vitest';
import {
  AppError,
  CANONICAL_ERROR_CODES,
  GHANA_REGIONS,
  NOTIFICATION_PROVIDER_KEYS,
  PAYMENT_PROVIDERS,
  ProviderNotConfiguredError,
  TenantAccessError,
  ValidationError,
  formatCurrencyGHS,
  isAppError,
  isValidGhanaPhone,
  normalizeGhanaPhone,
  tryNormalizeGhanaPhone,
} from '@school360/shared';

describe('shared: constants', () => {
  it('has 16 Ghana regions', () => {
    expect(GHANA_REGIONS).toHaveLength(16);
  });
  it('lists all payment providers', () => {
    expect([...PAYMENT_PROVIDERS].sort()).toEqual(
      ['at_money', 'bank_transfer', 'manual', 'mtn_momo', 'paystack', 'telecel_cash'].sort(),
    );
  });
  it('lists all notification providers', () => {
    expect([...NOTIFICATION_PROVIDER_KEYS].sort()).toEqual(
      ['arkesel_sms', 'db_in_app', 'fcm_push', 'hubtel_sms', 'meta_whatsapp', 'resend', 'smtp'].sort(),
    );
  });
});

describe('shared: phone', () => {
  it.each(['0244123456', '+233244123456', '233244123456', '024 412 3456'])('normalizes %s', (p) => {
    expect(normalizeGhanaPhone(p)).toBe('+233244123456');
  });
  it('rejects invalid numbers', () => {
    expect(() => normalizeGhanaPhone('12345')).toThrow();
    expect(tryNormalizeGhanaPhone('abc')).toBeNull();
    expect(tryNormalizeGhanaPhone(null)).toBeNull();
    expect(isValidGhanaPhone('12345')).toBe(false);
    expect(isValidGhanaPhone('0244123456')).toBe(true);
  });
});

describe('shared: currency', () => {
  it('formats GHS amounts', () => {
    const out = formatCurrencyGHS(1234.5);
    expect(out).toContain('1,234.50');
  });
});

describe('shared: errors', () => {
  it('constructs typed errors with canonical codes', () => {
    const v = new ValidationError('bad', [{ field: 'a', reason: 'b' }]);
    expect(v).toBeInstanceOf(AppError);
    expect(isAppError(v)).toBe(true);
    expect(CANONICAL_ERROR_CODES).toContain(v.code);
    expect(isAppError(new Error('x'))).toBe(false);
  });
  it('ProviderNotConfiguredError carries missing keys', () => {
    const e = new ProviderNotConfiguredError({
      providerKey: 'paystack',
      channel: 'payment',
      missingKeys: ['PAYSTACK_SECRET_KEY'],
    });
    expect(e.missingKeys).toEqual(['PAYSTACK_SECRET_KEY']);
    expect(CANONICAL_ERROR_CODES).toContain(e.code);
  });
  it('TenantAccessError is an AppError', () => {
    expect(new TenantAccessError()).toBeInstanceOf(AppError);
  });
});
