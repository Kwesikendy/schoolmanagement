import { ProviderNotConfiguredError, ValidationError } from '@school360/shared';
import { inAppNotificationConfigSchema } from '@school360/validation';
import type {
  ConfigValidationResult,
  InAppNotificationConfigInput,
  InAppNotificationRecordInput,
  NotificationBatchResult,
  NotificationExecutionContext,
  NotificationHealthCheckOptions,
  NotificationMessage,
  NotificationProvider,
  NotificationProviderHealth,
  NotificationSendResult,
} from '../types';
import {
  assertTenantMessageMatch,
  cleanString,
  nowIso,
  resolveNotificationIsEnabled,
  runWithConcurrency,
  summarizeBatch,
  validateActionUrl,
  validateUuidField,
  validateWithZodSchema,
} from '../utils';

function prepareInAppRecord(
  ctx: NotificationExecutionContext,
  message: NotificationMessage,
): InAppNotificationRecordInput {
  assertTenantMessageMatch(ctx, message, 'in_app');
  const schoolId = validateUuidField(ctx.schoolId, 'schoolId');
  const recipientProfileId = validateUuidField(
    message.recipientProfileId ?? message.to,
    'recipientProfileId',
  );
  const title = cleanString(message.title ?? message.subject);
  if (!title) {
    throw new ValidationError('In-app notification title is required', [
      { field: 'title', reason: 'Title cannot be empty' },
    ]);
  }
  const body = cleanString(message.body);
  if (!body) {
    throw new ValidationError('In-app notification body is required', [
      { field: 'body', reason: 'Body cannot be empty' },
    ]);
  }
  const actionUrl = validateActionUrl(message.actionUrl);

  return {
    schoolId,
    recipientProfileId,
    channel: 'in_app',
    title,
    body,
    category: message.category ?? null,
    actionUrl,
    metadata: message.metadata ?? {},
  };
}

export class DbInAppNotificationProvider
  implements NotificationProvider<'in_app', 'db_in_app', InAppNotificationConfigInput>
{
  readonly channel = 'in_app' as const;
  readonly providerKey = 'db_in_app' as const;
  readonly displayName = 'In-App Database Notifications';

  validateConfig(rawConfig: unknown): ConfigValidationResult<InAppNotificationConfigInput> {
    return validateWithZodSchema(rawConfig, this.providerKey, inAppNotificationConfigSchema, []);
  }

  private assertReady(ctx: NotificationExecutionContext) {
    const isEnabled = resolveNotificationIsEnabled(ctx, this.providerKey);
    if (!isEnabled) {
      throw new ProviderNotConfiguredError({
        providerKey: this.providerKey,
        channel: 'notification',
        missingKeys: ['is_enabled'],
        message: 'In-app notifications are disabled for this school',
      });
    }
    if (!ctx.inAppStore) {
      throw new ProviderNotConfiguredError({
        providerKey: this.providerKey,
        channel: 'notification',
        missingKeys: ['in_app_store'],
        message: 'In-app notification database store is not configured',
      });
    }
    return ctx.inAppStore;
  }

  async healthCheck(
    ctx: NotificationExecutionContext,
    _options?: NotificationHealthCheckOptions,
  ): Promise<NotificationProviderHealth> {
    const isEnabled = resolveNotificationIsEnabled(ctx, this.providerKey);
    const configPublic = { storage: 'postgresql.notifications' };

    if (!isEnabled) {
      return {
        type: 'notification',
        channel: this.channel,
        providerKey: this.providerKey,
        displayName: this.displayName,
        isEnabled: false,
        configured: false,
        status: 'NOT_CONFIGURED',
        missingKeys: ['is_enabled'],
        checkedAt: nowIso(ctx),
        configPublic,
        message: 'In-app notifications are disabled for this school',
      };
    }

    if (!ctx.inAppStore) {
      return {
        type: 'notification',
        channel: this.channel,
        providerKey: this.providerKey,
        displayName: this.displayName,
        isEnabled: true,
        configured: false,
        status: 'NOT_CONFIGURED',
        missingKeys: ['in_app_store'],
        checkedAt: nowIso(ctx),
        configPublic,
        message: 'In-app notification store adapter is missing',
      };
    }

    if (ctx.inAppStore.ping) {
      try {
        const ok = await ctx.inAppStore.ping(ctx.schoolId);
        if (!ok) {
          return {
            type: 'notification',
            channel: this.channel,
            providerKey: this.providerKey,
            displayName: this.displayName,
            isEnabled: true,
            configured: true,
            status: 'DEGRADED',
            missingKeys: [],
            checkedAt: nowIso(ctx),
            configPublic,
            message: 'In-app notification store ping returned false',
          };
        }
      } catch (error) {
        return {
          type: 'notification',
          channel: this.channel,
          providerKey: this.providerKey,
          displayName: this.displayName,
          isEnabled: true,
          configured: true,
          status: 'DEGRADED',
          missingKeys: [],
          checkedAt: nowIso(ctx),
          configPublic,
          message:
            error instanceof Error ? error.message : 'In-app notification store ping failed',
        };
      }
    }

    return {
      type: 'notification',
      channel: this.channel,
      providerKey: this.providerKey,
      displayName: this.displayName,
      isEnabled: true,
      configured: true,
      status: 'READY',
      missingKeys: [],
      checkedAt: nowIso(ctx),
      configPublic,
      message: 'In-app notification store is ready',
    };
  }

  async send(
    ctx: NotificationExecutionContext,
    message: NotificationMessage,
  ): Promise<NotificationSendResult> {
    const store = this.assertReady(ctx);
    const input = prepareInAppRecord(ctx, message);

    try {
      const created = await store.create(input);
      return {
        ok: true,
        status: 'delivered',
        channel: this.channel,
        providerKey: this.providerKey,
        recipient: input.recipientProfileId,
        providerMessageId: created.id,
        notificationId: created.id,
        retryable: false,
        timestamp: created.createdAt || nowIso(ctx),
      };
    } catch (error) {
      return {
        ok: false,
        status: 'failed' as const,
        channel: this.channel,
        providerKey: this.providerKey,
        recipient: input.recipientProfileId,
        providerMessageId: null,
        errorCode: 'STORE_WRITE_FAILED',
        errorMessage:
          error instanceof Error ? error.message : 'Failed to persist in-app notification',
        retryable: true,
        timestamp: nowIso(ctx),
      };
    }
  }

  async sendBatch(
    ctx: NotificationExecutionContext,
    messages: readonly NotificationMessage[],
  ): Promise<NotificationBatchResult> {
    const store = this.assertReady(ctx);
    if (messages.length === 0) {
      return summarizeBatch(this.channel, this.providerKey, []);
    }

    if (store.createBatch) {
      const results = new Array<NotificationSendResult>(messages.length);
      const validItems: Array<{ index: number; input: InAppNotificationRecordInput }> = [];

      for (let i = 0; i < messages.length; i += 1) {
        const msg = messages[i];
        if (!msg) continue;
        try {
          validItems.push({ index: i, input: prepareInAppRecord(ctx, msg) });
        } catch (error) {
          results[i] = {
            ok: false,
            status: 'failed' as const,
            channel: this.channel,
            providerKey: this.providerKey,
            recipient: msg.recipientProfileId ?? msg.to,
            providerMessageId: null,
            errorCode: error instanceof ValidationError ? error.code : 'ERR_VALIDATION_FAILED',
            errorMessage: error instanceof Error ? error.message : 'Invalid in-app notification',
            retryable: false,
            timestamp: nowIso(ctx),
          };
        }
      }

      if (validItems.length > 0) {
        try {
          const createdList = await store.createBatch(validItems.map((item) => item.input));
          validItems.forEach((item, idx) => {
            const created = createdList[idx];
            if (created) {
              results[item.index] = {
                ok: true,
                status: 'delivered',
                channel: this.channel,
                providerKey: this.providerKey,
                recipient: item.input.recipientProfileId,
                providerMessageId: created.id,
                notificationId: created.id,
                retryable: false,
                timestamp: created.createdAt || nowIso(ctx),
              };
            } else {
              results[item.index] = {
                ok: false,
                status: 'failed' as const,
                channel: this.channel,
                providerKey: this.providerKey,
                recipient: item.input.recipientProfileId,
                providerMessageId: null,
                errorCode: 'STORE_WRITE_FAILED',
                errorMessage: 'In-app batch insert omitted record',
                retryable: true,
                timestamp: nowIso(ctx),
              };
            }
          });
        } catch (error) {
          for (const item of validItems) {
            results[item.index] = {
              ok: false,
              status: 'failed' as const,
              channel: this.channel,
              providerKey: this.providerKey,
              recipient: item.input.recipientProfileId,
              providerMessageId: null,
              errorCode: 'STORE_WRITE_FAILED',
              errorMessage:
                error instanceof Error ? error.message : 'In-app batch persistence failed',
              retryable: true,
              timestamp: nowIso(ctx),
            };
          }
        }
      }

      return summarizeBatch(this.channel, this.providerKey, results);
    }

    const results = await runWithConcurrency(messages, 5, async (msg) => {
      try {
        return await this.send(ctx, msg);
      } catch (error) {
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient: msg.recipientProfileId ?? msg.to,
          providerMessageId: null,
          errorCode: error instanceof ValidationError ? error.code : 'ERR_VALIDATION_FAILED',
          errorMessage: error instanceof Error ? error.message : 'Invalid in-app notification',
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
    });

    return summarizeBatch(this.channel, this.providerKey, results);
  }
}
