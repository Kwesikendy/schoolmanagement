import {
  NOTIFICATION_PROVIDER_KEYS,
  type NotificationChannel,
  type NotificationProviderKey,
  ProviderNotConfiguredError,
  ValidationError,
} from '@school360/shared';
import {
  ArkeselSmsProvider,
  DbInAppNotificationProvider,
  FcmPushProvider,
  HubtelSmsProvider,
  MetaWhatsAppProvider,
  ResendEmailProvider,
  SmtpEmailProvider,
} from './providers';
import type {
  NotificationExecutionContext,
  NotificationHealthCheckOptions,
  NotificationMessage,
  NotificationProvider,
  NotificationProviderHealth,
  NotificationSendResult,
} from './types';
import {
  CHANNEL_PROVIDER_KEYS,
  DEFAULT_CHANNEL_PROVIDERS,
  PROVIDER_CHANNEL_MAP,
  extractEnvProviderConfig,
  normalizeEnv,
  nowIso,
} from './utils';

export function createDefaultNotificationProviders(): NotificationProvider[] {
  return [
    new ResendEmailProvider(),
    new SmtpEmailProvider(),
    new HubtelSmsProvider(),
    new ArkeselSmsProvider(),
    new MetaWhatsAppProvider(),
    new FcmPushProvider(),
    new DbInAppNotificationProvider(),
  ];
}

export class NotificationProviderRegistry {
  private readonly providers = new Map<NotificationProviderKey, NotificationProvider>();

  constructor(
    providers: readonly NotificationProvider[] = createDefaultNotificationProviders(),
  ) {
    for (const provider of providers) {
      this.providers.set(provider.providerKey, provider);
    }
  }

  register(provider: NotificationProvider): void {
    this.providers.set(provider.providerKey, provider);
  }

  getByKey(providerKey: NotificationProviderKey): NotificationProvider {
    const provider = this.providers.get(providerKey);
    if (!provider) {
      throw new ProviderNotConfiguredError({
        channel: 'notification',
        providerKey,
        missingKeys: ['provider_registration'],
      });
    }
    return provider;
  }

  get(
    channel: NotificationChannel,
    providerKey?: NotificationProviderKey,
    ctx?: NotificationExecutionContext,
  ): NotificationProvider {
    if (providerKey) {
      if (PROVIDER_CHANNEL_MAP[providerKey] !== channel) {
        throw new ValidationError(
          `Provider "${providerKey}" does not belong to notification channel "${channel}"`,
          [
            {
              field: 'providerKey',
              reason: `Expected channel "${PROVIDER_CHANNEL_MAP[providerKey]}"`,
            },
          ],
        );
      }
      return this.getByKey(providerKey);
    }

    const resolvedKey = this.resolveActiveProviderKey(channel, ctx);
    return this.getByKey(resolvedKey);
  }

  resolveActiveProviderKey(
    channel: NotificationChannel,
    ctx?: NotificationExecutionContext,
  ): NotificationProviderKey {
    const candidates = CHANNEL_PROVIDER_KEYS[channel];

    // 1. Enabled school-level override
    for (const key of candidates) {
      if (ctx?.schoolConfigs?.[key]?.isEnabled === true) {
        return key;
      }
    }

    // 2. Enabled platform-level override (unless explicitly disabled at school level)
    for (const key of candidates) {
      const schoolDisabled = ctx?.schoolConfigs?.[key]?.isEnabled === false;
      if (!schoolDisabled && ctx?.platformConfigs?.[key]?.isEnabled === true) {
        return key;
      }
    }

    // 3. Explicit server env selector (EMAIL_PROVIDER / SMS_PROVIDER) or configured env credentials
    const env = normalizeEnv(ctx?.env as Record<string, unknown> | undefined);
    if (channel === 'email') {
      const envEmail = env.EMAIL_PROVIDER;
      if (envEmail === 'resend' || envEmail === 'smtp') {
        return envEmail;
      }
      const resendCfg = extractEnvProviderConfig('resend', env);
      const smtpCfg = extractEnvProviderConfig('smtp', env);
      if (this.providers.get('resend')?.validateConfig(resendCfg).valid) return 'resend';
      if (this.providers.get('smtp')?.validateConfig(smtpCfg).valid) return 'smtp';
    }

    if (channel === 'sms') {
      const envSms = env.SMS_PROVIDER;
      if (envSms === 'hubtel_sms' || envSms === 'arkesel_sms') {
        return envSms;
      }
      const hubtelCfg = extractEnvProviderConfig('hubtel_sms', env);
      const arkeselCfg = extractEnvProviderConfig('arkesel_sms', env);
      if (this.providers.get('hubtel_sms')?.validateConfig(hubtelCfg).valid) return 'hubtel_sms';
      if (this.providers.get('arkesel_sms')?.validateConfig(arkeselCfg).valid) return 'arkesel_sms';
    }

    // 4. Deterministic channel default
    return DEFAULT_CHANNEL_PROVIDERS[channel];
  }

  listProviders(channel?: NotificationChannel): readonly NotificationProvider[] {
    const ordered = NOTIFICATION_PROVIDER_KEYS.map((key) => this.providers.get(key)).filter(
      (p): p is NotificationProvider => p !== undefined,
    );
    return channel ? ordered.filter((p) => p.channel === channel) : ordered;
  }

  async listHealth(
    ctx: NotificationExecutionContext,
    options?: NotificationHealthCheckOptions,
  ): Promise<NotificationProviderHealth[]> {
    const providers = this.listProviders();
    return Promise.all(providers.map((provider) => provider.healthCheck(ctx, options)));
  }

  async send(
    ctx: NotificationExecutionContext,
    message: NotificationMessage,
    providerKey?: NotificationProviderKey,
  ): Promise<NotificationSendResult> {
    const provider = this.get(message.channel, providerKey, ctx);
    return provider.send(ctx, message);
  }

  async sendSafe(
    ctx: NotificationExecutionContext,
    message: NotificationMessage,
    providerKey?: NotificationProviderKey,
  ): Promise<NotificationSendResult> {
    const provider = this.get(message.channel, providerKey, ctx);
    try {
      return await provider.send(ctx, message);
    } catch (error) {
      if (error instanceof ProviderNotConfiguredError) {
        return {
          ok: false,
          status: 'failed_not_configured',
          channel: provider.channel,
          providerKey: provider.providerKey,
          recipient: message.to,
          providerMessageId: null,
          errorCode: error.code,
          errorMessage: error.message,
          missingKeys: error.missingKeys,
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
      throw error;
    }
  }
}

export async function trySendNotification(
  registry: NotificationProviderRegistry,
  ctx: NotificationExecutionContext,
  message: NotificationMessage,
  providerKey?: NotificationProviderKey,
): Promise<NotificationSendResult> {
  return registry.sendSafe(ctx, message, providerKey);
}

export function createNotificationProviderRegistry(
  providers?: readonly NotificationProvider[],
): NotificationProviderRegistry {
  return new NotificationProviderRegistry(providers);
}

export const notificationProviderRegistry = new NotificationProviderRegistry();
