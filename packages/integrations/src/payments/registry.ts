import { PAYMENT_PROVIDERS, type PaymentProviderKey, ValidationError } from '@school360/shared';
import {
  AtMoneyPaymentProvider,
  BankTransferPaymentProvider,
  ManualPaymentProvider,
  MtnMomoPaymentProvider,
  PaystackPaymentProvider,
  TelecelCashPaymentProvider,
} from './providers';
import type {
  PaymentProvider,
  PaymentProviderContext,
  PaymentProviderHealthResult,
} from './types';

export class PaymentProviderRegistry {
  private readonly providers: Map<PaymentProviderKey, PaymentProvider>;

  constructor(providers?: readonly PaymentProvider[]) {
    const initial = providers ?? [
      new PaystackPaymentProvider(),
      new MtnMomoPaymentProvider(),
      new TelecelCashPaymentProvider(),
      new AtMoneyPaymentProvider(),
      new BankTransferPaymentProvider(),
      new ManualPaymentProvider(),
    ];
    this.providers = new Map(initial.map((provider) => [provider.providerKey, provider]));
  }

  has(providerKey: string): providerKey is PaymentProviderKey {
    return (
      (PAYMENT_PROVIDERS as readonly string[]).includes(providerKey) &&
      this.providers.has(providerKey as PaymentProviderKey)
    );
  }

  get(providerKey: PaymentProviderKey): PaymentProvider {
    const provider = this.providers.get(providerKey);
    if (!provider) {
      throw new ValidationError(`Unknown payment provider: ${providerKey}`, [
        { field: 'providerKey', reason: `Supported providers: ${PAYMENT_PROVIDERS.join(', ')}` },
      ]);
    }
    return provider;
  }

  listProviders(): PaymentProvider[] {
    return PAYMENT_PROVIDERS.map((key) => this.providers.get(key)).filter(
      (provider): provider is PaymentProvider => provider !== undefined,
    );
  }

  async listHealth(ctx: PaymentProviderContext): Promise<PaymentProviderHealthResult[]> {
    const orderedProviders = this.listProviders();
    return Promise.all(
      orderedProviders.map((provider) => {
        const providerSchoolConfig =
          ctx.schoolConfigs?.[provider.providerKey] ??
          (ctx.schoolConfig?.provider_key === provider.providerKey ? ctx.schoolConfig : null);

        return provider.healthCheck({
          ...ctx,
          schoolConfig: providerSchoolConfig,
        });
      }),
    );
  }
}

export function createPaymentProviderRegistry(
  providers?: readonly PaymentProvider[],
): PaymentProviderRegistry {
  return new PaymentProviderRegistry(providers);
}

export const paymentProviderRegistry = new PaymentProviderRegistry();
