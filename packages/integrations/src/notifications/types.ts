import type { ProviderHealthStatus } from '@school360/api-contracts';
import type { NotificationChannel, NotificationProviderKey } from '@school360/shared';
import type {
  ServerEnv,
  arkeselSmsConfigSchema,
  hubtelSmsConfigSchema,
  inAppNotificationConfigSchema,
  pushFcmConfigSchema,
  resendEmailConfigSchema,
  smtpEmailConfigSchema,
  whatsappConfigSchema,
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

export type ResendEmailConfigInput = z.infer<typeof resendEmailConfigSchema>;
export type SmtpEmailConfigInput = z.infer<typeof smtpEmailConfigSchema>;
export type HubtelSmsConfigInput = z.infer<typeof hubtelSmsConfigSchema>;
export type ArkeselSmsConfigInput = z.infer<typeof arkeselSmsConfigSchema>;
export type WhatsappConfigInput = z.infer<typeof whatsappConfigSchema>;
export type PushFcmConfigInput = z.infer<typeof pushFcmConfigSchema>;
export type InAppNotificationConfigInput = z.infer<typeof inAppNotificationConfigSchema>;

export type NotificationConfigByProvider = {
  resend: ResendEmailConfigInput;
  smtp: SmtpEmailConfigInput;
  hubtel_sms: HubtelSmsConfigInput;
  arkesel_sms: ArkeselSmsConfigInput;
  meta_whatsapp: WhatsappConfigInput;
  fcm_push: PushFcmConfigInput;
  db_in_app: InAppNotificationConfigInput;
};

export interface SchoolNotificationProviderRecord {
  providerKey: NotificationProviderKey;
  channel: NotificationChannel;
  isEnabled: boolean;
  configPublic?: Record<string, unknown>;
  secrets?: Record<string, unknown>;
}

export interface InAppNotificationRecordInput {
  schoolId: string;
  recipientProfileId: string;
  channel: 'in_app';
  title: string;
  body: string;
  category?: string | null;
  actionUrl?: string | null;
  metadata?: Record<string, unknown>;
}

export interface InAppNotificationRecord {
  id: string;
  schoolId: string;
  recipientProfileId: string;
  createdAt: string;
}

export interface InAppNotificationStore {
  create(input: InAppNotificationRecordInput): Promise<InAppNotificationRecord>;
  createBatch?(inputs: readonly InAppNotificationRecordInput[]): Promise<InAppNotificationRecord[]>;
  ping?(schoolId: string): Promise<boolean>;
}

export interface SmtpSendPayload {
  fromAddress: string;
  fromName?: string;
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
}

export interface SmtpSendResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
  response: string;
}

export interface SmtpTransportAdapter {
  sendMail(config: SmtpEmailConfigInput, payload: SmtpSendPayload): Promise<SmtpSendResult>;
  verifyConnection?(config: SmtpEmailConfigInput): Promise<{ ok: boolean; message?: string }>;
}

export interface NotificationExecutionContext {
  schoolId: string;
  actorId?: string | null;
  requestId?: string;
  env?: Partial<ServerEnv> | Record<string, string | undefined>;
  schoolConfigs?: Partial<Record<NotificationProviderKey, SchoolNotificationProviderRecord>>;
  platformConfigs?: Partial<Record<NotificationProviderKey, SchoolNotificationProviderRecord>>;
  inAppStore?: InAppNotificationStore;
  fetchFn?: FetchLike;
  fetchImpl?: FetchLike;
  smtpTransport?: SmtpTransportAdapter;
  now?: () => Date;
}

export type NotificationProviderContext = NotificationExecutionContext;

export interface NotificationMessage {
  channel: NotificationChannel;
  /** Target recipient: email address, E.164/Ghana phone, FCM device token, or profile UUID for in_app */
  to: string;
  /** Optional explicit tenant check; if provided and !== ctx.schoolId, throws TenantAccessError */
  schoolId?: string;
  /** Explicit profile UUID for db_in_app (falls back to `to` if omitted) */
  recipientProfileId?: string;
  subject?: string;
  title?: string;
  body: string;
  htmlBody?: string;
  replyTo?: string;
  category?: string | null;
  actionUrl?: string | null;
  idempotencyKey?: string;
  /** Meta WhatsApp approved utility template fields */
  templateName?: string;
  templateLanguage?: string;
  templateComponents?: Record<string, unknown>[];
  metadata?: Record<string, unknown>;
}

export interface NotificationHealthCheckOptions {
  /** When true on SMTP, performs live TCP/TLS handshake check */
  verifyConnection?: boolean;
}

export interface NotificationProviderHealth {
  type: 'notification';
  channel: NotificationChannel;
  providerKey: NotificationProviderKey;
  displayName: string;
  isEnabled: boolean;
  configured: boolean;
  status: ProviderHealthStatus;
  missingKeys: string[];
  checkedAt: string;
  configPublic: Record<string, unknown>;
  message?: string;
}

export type NotificationDeliveryStatus =
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'failed_not_configured';

export interface NotificationSendResult {
  ok: boolean;
  status: NotificationDeliveryStatus;
  channel: NotificationChannel;
  providerKey: NotificationProviderKey;
  recipient: string;
  providerMessageId: string | null;
  notificationId?: string;
  errorCode?: string;
  errorMessage?: string;
  httpStatus?: number;
  missingKeys?: string[];
  retryable: boolean;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface NotificationBatchResult {
  channel: NotificationChannel;
  providerKey: NotificationProviderKey;
  total: number;
  succeededCount: number;
  failedCount: number;
  results: NotificationSendResult[];
}

export interface NotificationProvider<
  TChannel extends NotificationChannel = NotificationChannel,
  TKey extends NotificationProviderKey = NotificationProviderKey,
  TConfig = unknown,
> {
  readonly channel: TChannel;
  readonly providerKey: TKey;
  readonly displayName: string;
  validateConfig(rawConfig: unknown): ConfigValidationResult<TConfig>;
  healthCheck(
    ctx: NotificationExecutionContext,
    options?: NotificationHealthCheckOptions,
  ): Promise<NotificationProviderHealth>;
  send(
    ctx: NotificationExecutionContext,
    message: NotificationMessage,
  ): Promise<NotificationSendResult>;
  sendBatch(
    ctx: NotificationExecutionContext,
    messages: readonly NotificationMessage[],
  ): Promise<NotificationBatchResult>;
}
