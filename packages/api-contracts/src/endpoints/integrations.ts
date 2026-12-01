import type {
  NotificationChannel,
  NotificationProviderKey,
  PaymentProviderKey,
} from '@school360/shared';

export type ProviderHealthStatus = 'READY' | 'NOT_CONFIGURED' | 'DEGRADED';

export interface ProviderStatusDto {
  type: 'payment' | 'notification';
  key: PaymentProviderKey | NotificationProviderKey;
  channel?: NotificationChannel;
  display_name: string;
  is_enabled: boolean;
  configured: boolean;
  health_status: ProviderHealthStatus;
  missing_keys: string[];
  mode?: 'test' | 'live';
  last_checked_at: string | null;
  config_public: Record<string, unknown>;
}

export interface ProvidersOverviewResponseDto {
  payment_providers: ProviderStatusDto[];
  notification_providers: ProviderStatusDto[];
}

export interface ProviderHealthCheckDto {
  type: 'payment' | 'notification';
  key: string;
  configured: boolean;
  status: ProviderHealthStatus;
  missing_keys: string[];
  checked_at: string;
}
