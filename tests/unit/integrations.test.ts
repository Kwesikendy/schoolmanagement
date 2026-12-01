import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createPaymentProviderRegistry,
  createNotificationProviderRegistry,
} from '../../packages/integrations/src/index';
import { ProviderNotConfiguredError } from '../../packages/shared/src/index';

const TEST_SCHOOL_ID = '00000000-0000-4000-8000-000000000001';

describe('PaymentProviderRegistry & unconfigured fail-closed behavior', () => {
  const registry = createPaymentProviderRegistry();

  it('registers all 6 payment providers', () => {
    const keys = registry.listProviders().map((p) => p.providerKey);
    expect(keys).toEqual([
      'paystack',
      'mtn_momo',
      'telecel_cash',
      'at_money',
      'bank_transfer',
      'manual',
    ]);
  });

  it('reports unconfigured health cleanly when env is empty', async () => {
    const health = await registry.listHealth({ schoolId: TEST_SCHOOL_ID, env: {} });
    const paystack = health.find((h) => h.providerKey === 'paystack');
    const momo = health.find((h) => h.providerKey === 'mtn_momo');
    expect(paystack?.configured).toBe(false);
    expect(paystack?.status).toBe('NOT_CONFIGURED');
    expect(paystack?.missingKeys.length).toBeGreaterThan(0);
    expect(momo?.configured).toBe(false);
  });

  it.each(['paystack', 'mtn_momo', 'telecel_cash', 'at_money'] as const)(
    'throws ProviderNotConfiguredError on initializePayment for unconfigured %s',
    async (providerKey) => {
      const provider = registry.get(providerKey);
      await expect(
        provider.initializePayment(
          { schoolId: TEST_SCHOOL_ID, env: {} },
          {
            reference: 'PAY-REF-001',
            amount: '250.00',
            currency: 'GHS',
            payerEmail: 'parent@example.com',
            payerPhone: '+233244000111',
          },
        ),
      ).rejects.toThrow(ProviderNotConfiguredError);
    },
  );

  it.each(['paystack', 'mtn_momo', 'telecel_cash', 'at_money'] as const)(
    'throws ProviderNotConfiguredError on verifyPayment for unconfigured %s',
    async (providerKey) => {
      const provider = registry.get(providerKey);
      await expect(
        provider.verifyPayment({ schoolId: TEST_SCHOOL_ID, env: {} }, 'PAY-REF-001'),
      ).rejects.toThrow(ProviderNotConfiguredError);
    },
  );

  it('verifies Paystack webhook HMAC-SHA512 signature and rejects tampered payloads', () => {
    const provider = registry.get('paystack');
    const webhookSecret = 'whsec_test_school360_secret_12345';
    const rawBody = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'SCH-001', amount: 25000, currency: 'GHS', status: 'success' },
    });
    const validSig = createHmac('sha512', webhookSecret).update(rawBody).digest('hex');

    const ok = provider.verifyWebhookSignature(
      { 'x-paystack-signature': validSig },
      rawBody,
      webhookSecret,
    );
    expect(ok.valid).toBe(true);

    const tampered = provider.verifyWebhookSignature(
      { 'x-paystack-signature': validSig },
      rawBody.replace('25000', '99999'),
      webhookSecret,
    );
    expect(tampered.valid).toBe(false);
  });
});

describe('NotificationProviderRegistry & unconfigured fail-closed behavior', () => {
  const registry = createNotificationProviderRegistry();

  it('lists health for all 7 notification providers without fabricating configured status', async () => {
    const health = await registry.listHealth({ schoolId: TEST_SCHOOL_ID, env: {} });
    expect(health.length).toBe(7);
    const resend = health.find((h) => h.providerKey === 'resend');
    const hubtel = health.find((h) => h.providerKey === 'hubtel_sms');
    const whatsapp = health.find((h) => h.providerKey === 'meta_whatsapp');
    expect(resend?.configured).toBe(false);
    expect(hubtel?.configured).toBe(false);
    expect(whatsapp?.configured).toBe(false);
  });

  it.each([
    ['email', 'resend', 'parent@example.com'],
    ['email', 'smtp', 'parent@example.com'],
    ['sms', 'hubtel_sms', '+233244000111'],
    ['sms', 'arkesel_sms', '+233244000111'],
    ['whatsapp', 'meta_whatsapp', '+233244000111'],
    ['push', 'fcm_push', 'fcm-device-token-abc'],
  ] as const)(
    'throws ProviderNotConfiguredError when sending via unconfigured %s (%s)',
    async (channel, providerKey, recipient) => {
      const provider = registry.get(channel, providerKey);
      await expect(
        provider.send(
          { schoolId: TEST_SCHOOL_ID, env: {} },
          {
            channel,
            to: recipient,
            subject: 'Fee Notice',
            body: 'Term 1 invoice is ready.',
          },
        ),
      ).rejects.toThrow(ProviderNotConfiguredError);
    },
  );
});
