import { describe, expect, it } from 'vitest';
import {
  emailSchema,
  ghanaPhoneSchema,
  parsePublicEnv,
  parseServerEnv,
  paystackConfigSchema,
  resendEmailConfigSchema,
  uuidSchema,
} from '@school360/validation';

describe('validation: common', () => {
  it('validates uuid', () => {
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(uuidSchema.safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(true);
  });
  it('validates email', () => {
    expect(emailSchema.safeParse('a@b.com').success).toBe(true);
    expect(emailSchema.safeParse('nope').success).toBe(false);
  });
  it('normalizes Ghana phone', () => {
    const r = ghanaPhoneSchema.safeParse('0244123456');
    expect(r.success && r.data).toBe('+233244123456');
    expect(ghanaPhoneSchema.safeParse('123').success).toBe(false);
  });
});

describe('validation: provider schemas', () => {
  it('rejects paystack config with wrong key prefixes', () => {
    const r = paystackConfigSchema.safeParse({
      provider_key: 'paystack',
      public_key: 'x',
      secret_key: 'y',
      mode: 'test',
    });
    expect(r.success).toBe(false);
  });
  it('accepts valid paystack config', () => {
    const r = paystackConfigSchema.safeParse({
      provider_key: 'paystack',
      public_key: 'pk_test_abc',
      secret_key: 'sk_test_abc',
      mode: 'test',
    });
    expect(r.success).toBe(true);
  });
  it('defaults resend from_name', () => {
    const r = resendEmailConfigSchema.safeParse({
      provider_key: 'resend',
      api_key: 're_123',
      from_address: 'noreply@example.com',
    });
    expect(r.success && r.data.from_name).toBe('MasterMade School360');
  });
});

describe('validation: env', () => {
  it('fails public env with missing values', () => {
    expect(() => parsePublicEnv({})).toThrow();
  });
  it('fails server env with missing values', () => {
    expect(() => parseServerEnv({})).toThrow();
  });
});
