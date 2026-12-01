import { randomUUID } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import { ValidationError } from '@school360/shared';
import { smtpEmailConfigSchema } from '@school360/validation';
import type {
  ConfigValidationResult,
  NotificationBatchResult,
  NotificationExecutionContext,
  NotificationHealthCheckOptions,
  NotificationMessage,
  NotificationProvider,
  NotificationProviderHealth,
  NotificationSendResult,
  SmtpEmailConfigInput,
  SmtpSendPayload,
  SmtpSendResult,
  SmtpTransportAdapter,
} from '../types';
import {
  DEFAULT_NOTIFICATION_TIMEOUT_MS,
  assertExternalProviderConfigured,
  assertNoCrlf,
  assertTenantMessageMatch,
  cleanString,
  maskUserIdentifier,
  normalizeEmailAddress,
  nowIso,
  resolveExternalProviderConfig,
  runWithConcurrency,
  summarizeBatch,
  validateWithZodSchema,
} from '../utils';

interface SmtpResponse {
  code: number;
  lines: string[];
  raw: string;
}

class SmtpClientSession {
  private socket: net.Socket | tls.TLSSocket;
  private buffer = '';
  private waiters: Array<{
    resolve: (res: SmtpResponse) => void;
    reject: (err: Error) => void;
  }> = [];
  private closedError: Error | null = null;

  constructor(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
    this.attachListeners(socket);
  }

  private attachListeners(sock: net.Socket | tls.TLSSocket): void {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      this.flushResponses();
    });
    sock.on('error', (err: Error) => {
      this.failWaiters(err);
    });
    sock.on('close', () => {
      this.failWaiters(new Error('SMTP connection closed unexpectedly'));
    });
    sock.on('timeout', () => {
      this.failWaiters(new Error('SMTP socket timeout'));
      sock.destroy();
    });
  }

  private failWaiters(err: Error): void {
    this.closedError = err;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      waiter?.reject(err);
    }
  }

  private flushResponses(): void {
    while (this.waiters.length > 0) {
      const lines = this.buffer.split(/\r?\n/);
      // Last element is partial line unless buffer ends with newline
      const completeLines = lines.slice(0, -1);
      if (completeLines.length === 0) break;

      let endIdx = -1;
      let code = 0;
      for (let i = 0; i < completeLines.length; i += 1) {
        const line = completeLines[i] ?? '';
        const match = /^(\d{3})([ -])(.*)$/.exec(line);
        if (match && match[2] === ' ') {
          code = Number(match[1]);
          endIdx = i;
          break;
        }
      }

      if (endIdx === -1) break;

      const consumedLines = completeLines.slice(0, endIdx + 1);
      // Rebuild remainder from unprocessed lines + trailing incomplete line
      const remainingLines = [...completeLines.slice(endIdx + 1), lines[lines.length - 1] ?? ''];
      this.buffer = remainingLines.join('\r\n');

      const waiter = this.waiters.shift();
      waiter?.resolve({
        code,
        lines: consumedLines,
        raw: consumedLines.join('\n'),
      });
    }
  }

  readResponse(): Promise<SmtpResponse> {
    if (this.closedError) {
      return Promise.reject(this.closedError);
    }
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.flushResponses();
    });
  }

  async sendCommand(command: string, expectedCodes: readonly number[]): Promise<SmtpResponse> {
    this.socket.write(`${command}\r\n`);
    const res = await this.readResponse();
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error ${res.code}: ${res.raw}`);
    }
    return res;
  }

  async sendDataBlock(rawMessage: string): Promise<SmtpResponse> {
    const stuffed = rawMessage
      .replace(/\r?\n/g, '\r\n')
      .split('\r\n')
      .map((line) => (line.startsWith('.') ? `.${line}` : line))
      .join('\r\n');
    this.socket.write(`${stuffed}\r\n.\r\n`);
    const res = await this.readResponse();
    if (res.code !== 250) {
      throw new Error(`SMTP DATA rejected (${res.code}): ${res.raw}`);
    }
    return res;
  }

  async upgradeStartTls(host: string): Promise<void> {
    const plainSocket = this.socket;
    plainSocket.removeAllListeners('data');
    plainSocket.removeAllListeners('error');
    plainSocket.removeAllListeners('close');
    plainSocket.removeAllListeners('timeout');

    const tlsSocket = await new Promise<tls.TLSSocket>((resolve, reject) => {
      const upgraded = tls.connect(
        {
          socket: plainSocket,
          servername: host,
          rejectUnauthorized: true,
        },
        () => resolve(upgraded),
      );
      upgraded.once('error', reject);
    });

    tlsSocket.setTimeout(DEFAULT_NOTIFICATION_TIMEOUT_MS);
    this.socket = tlsSocket;
    this.attachListeners(tlsSocket);
  }

  close(): void {
    this.socket.end();
    this.socket.destroy();
  }
}

function openSmtpSocket(config: SmtpEmailConfigInput): Promise<net.Socket | tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      reject(err);
    };

    if (config.secure) {
      const sock = tls.connect(
        {
          host: config.host,
          port: config.port,
          servername: config.host,
          rejectUnauthorized: true,
        },
        () => {
          sock.off('error', onError);
          resolve(sock);
        },
      );
      sock.setTimeout(DEFAULT_NOTIFICATION_TIMEOUT_MS);
      sock.once('error', onError);
      return;
    }

    const sock = net.createConnection({ host: config.host, port: config.port }, () => {
      sock.off('error', onError);
      resolve(sock);
    });
    sock.setTimeout(DEFAULT_NOTIFICATION_TIMEOUT_MS);
    sock.once('error', onError);
  });
}

function buildMimeMessage(payload: SmtpSendPayload, messageId: string): string {
  const fromAddr = normalizeEmailAddress(payload.fromAddress, 'fromAddress');
  const toAddr = normalizeEmailAddress(payload.to, 'to');
  const subject = assertNoCrlf(payload.subject, 'subject');
  const fromHeader = payload.fromName
    ? `"${assertNoCrlf(payload.fromName, 'fromName').replace(/"/g, "'")}" <${fromAddr}>`
    : fromAddr;

  const headers: string[] = [
    `Message-ID: ${messageId}`,
    `Date: ${new Date().toUTCString()}`,
    `From: ${fromHeader}`,
    `To: ${toAddr}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
  ];

  if (payload.replyTo) {
    headers.push(`Reply-To: ${normalizeEmailAddress(payload.replyTo, 'replyTo')}`);
  }
  if (payload.headers) {
    for (const [k, v] of Object.entries(payload.headers)) {
      headers.push(`${assertNoCrlf(k, 'headerKey')}: ${assertNoCrlf(v, 'headerValue')}`);
    }
  }

  if (payload.html) {
    const boundary = `----=_Part_${randomUUID().replace(/-/g, '')}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    return [
      ...headers,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      payload.text,
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      payload.html,
      '',
      `--${boundary}--`,
    ].join('\r\n');
  }

  headers.push('Content-Type: text/plain; charset=UTF-8');
  headers.push('Content-Transfer-Encoding: 8bit');
  return [...headers, '', payload.text].join('\r\n');
}

export class NodeSmtpTransport implements SmtpTransportAdapter {
  private async connectAndAuthenticate(
    config: SmtpEmailConfigInput,
  ): Promise<SmtpClientSession> {
    const socket = await openSmtpSocket(config);
    const session = new SmtpClientSession(socket);

    try {
      const greeting = await session.readResponse();
      if (greeting.code !== 220) {
        throw new Error(`Unexpected SMTP greeting (${greeting.code})`);
      }

      const ehloDomain = config.from_address.split('@')[1] ?? 'localhost';
      let ehloRes = await session.sendCommand(`EHLO ${ehloDomain}`, [250]);

      if (!config.secure && ehloRes.raw.toUpperCase().includes('STARTTLS')) {
        await session.sendCommand('STARTTLS', [220]);
        await session.upgradeStartTls(config.host);
        ehloRes = await session.sendCommand(`EHLO ${ehloDomain}`, [250]);
      }

      const supportsPlain = ehloRes.raw.toUpperCase().includes('PLAIN');
      if (supportsPlain) {
        const token = Buffer.from(`\u0000${config.user}\u0000${config.pass}`, 'utf8').toString(
          'base64',
        );
        await session.sendCommand(`AUTH PLAIN ${token}`, [235]);
      } else {
        await session.sendCommand('AUTH LOGIN', [334]);
        await session.sendCommand(Buffer.from(config.user, 'utf8').toString('base64'), [334]);
        await session.sendCommand(Buffer.from(config.pass, 'utf8').toString('base64'), [235]);
      }

      return session;
    } catch (error) {
      session.close();
      throw error;
    }
  }

  async verifyConnection(
    config: SmtpEmailConfigInput,
  ): Promise<{ ok: boolean; message?: string }> {
    let session: SmtpClientSession | null = null;
    try {
      session = await this.connectAndAuthenticate(config);
      await session.sendCommand('QUIT', [221, 250]).catch(() => undefined);
      return { ok: true, message: 'SMTP handshake and authentication succeeded' };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'SMTP connection failed',
      };
    } finally {
      session?.close();
    }
  }

  async sendMail(config: SmtpEmailConfigInput, payload: SmtpSendPayload): Promise<SmtpSendResult> {
    const domain = payload.fromAddress.split('@')[1] ?? 'school360.local';
    const messageId = `<${randomUUID()}@${domain}>`;
    const mime = buildMimeMessage(payload, messageId);

    const session = await this.connectAndAuthenticate(config);
    try {
      await session.sendCommand(`MAIL FROM:<${payload.fromAddress}>`, [250]);
      await session.sendCommand(`RCPT TO:<${payload.to}>`, [250, 251]);
      await session.sendCommand('DATA', [354]);
      const dataRes = await session.sendDataBlock(mime);
      await session.sendCommand('QUIT', [221, 250]).catch(() => undefined);

      return {
        messageId,
        accepted: [payload.to],
        rejected: [],
        response: dataRes.raw,
      };
    } finally {
      session.close();
    }
  }
}

function buildSmtpPublicConfig(
  raw: Record<string, unknown>,
  parsed?: SmtpEmailConfigInput,
): Record<string, unknown> {
  const host = parsed?.host ?? cleanString(raw.host);
  const port = parsed?.port ?? (typeof raw.port === 'number' ? raw.port : Number(raw.port));
  const secure = parsed?.secure ?? (typeof raw.secure === 'boolean' ? raw.secure : undefined);
  const userMasked = maskUserIdentifier(parsed?.user ?? cleanString(raw.user));
  const fromAddress = parsed?.from_address ?? cleanString(raw.from_address);
  const fromName = parsed?.from_name ?? cleanString(raw.from_name);

  return {
    ...(host ? { host } : {}),
    ...(Number.isFinite(port) && port > 0 ? { port } : {}),
    ...(secure !== undefined ? { secure } : {}),
    ...(userMasked ? { user_masked: userMasked } : {}),
    ...(fromAddress ? { from_address: fromAddress } : {}),
    ...(fromName ? { from_name: fromName } : {}),
  };
}

function prepareSmtpPayload(
  config: SmtpEmailConfigInput,
  message: NotificationMessage,
): SmtpSendPayload {
  const to = normalizeEmailAddress(message.to, 'to');
  const fromAddress = normalizeEmailAddress(config.from_address, 'from_address');
  const subject = cleanString(message.subject ?? message.title);
  if (!subject) {
    throw new ValidationError('Email subject is required', [
      { field: 'subject', reason: 'Subject cannot be empty' },
    ]);
  }
  assertNoCrlf(subject, 'subject');

  const text = cleanString(message.body) ?? '';
  const html = cleanString(message.htmlBody);
  if (!text && !html) {
    throw new ValidationError('Email body is required', [
      { field: 'body', reason: 'Either text body or htmlBody must be provided' },
    ]);
  }

  return {
    fromAddress,
    fromName: config.from_name ? assertNoCrlf(config.from_name, 'from_name') : undefined,
    to,
    replyTo: message.replyTo ? normalizeEmailAddress(message.replyTo, 'replyTo') : undefined,
    subject,
    text: text || 'See HTML content.',
    html,
  };
}

export class SmtpEmailProvider
  implements NotificationProvider<'email', 'smtp', SmtpEmailConfigInput>
{
  readonly channel = 'email' as const;
  readonly providerKey = 'smtp' as const;
  readonly displayName = 'SMTP Email';

  private readonly defaultTransport: SmtpTransportAdapter;

  constructor(defaultTransport: SmtpTransportAdapter = new NodeSmtpTransport()) {
    this.defaultTransport = defaultTransport;
  }

  validateConfig(rawConfig: unknown): ConfigValidationResult<SmtpEmailConfigInput> {
    return validateWithZodSchema(
      rawConfig,
      this.providerKey,
      smtpEmailConfigSchema,
      ['host', 'port', 'user', 'pass', 'from_address'],
    );
  }

  async healthCheck(
    ctx: NotificationExecutionContext,
    options?: NotificationHealthCheckOptions,
  ): Promise<NotificationProviderHealth> {
    const resolved = resolveExternalProviderConfig({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildSmtpPublicConfig,
    });

    if (!resolved.ok) {
      return {
        type: 'notification',
        channel: this.channel,
        providerKey: this.providerKey,
        displayName: this.displayName,
        isEnabled: resolved.isEnabled,
        configured: false,
        status: 'NOT_CONFIGURED',
        missingKeys: resolved.missingKeys,
        checkedAt: nowIso(ctx),
        configPublic: resolved.configPublic,
        message: resolved.errors[0]?.reason ?? 'SMTP credentials are not configured',
      };
    }

    if (options?.verifyConnection) {
      const transport = ctx.smtpTransport ?? this.defaultTransport;
      if (transport.verifyConnection) {
        const probe = await transport.verifyConnection(resolved.config);
        return {
          type: 'notification',
          channel: this.channel,
          providerKey: this.providerKey,
          displayName: this.displayName,
          isEnabled: true,
          configured: true,
          status: probe.ok ? 'READY' : 'DEGRADED',
          missingKeys: [],
          checkedAt: nowIso(ctx),
          configPublic: resolved.configPublic,
          message: probe.message,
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
      configPublic: resolved.configPublic,
      message: 'SMTP email provider is configured',
    };
  }

  async send(
    ctx: NotificationExecutionContext,
    message: NotificationMessage,
  ): Promise<NotificationSendResult> {
    const { config } = assertExternalProviderConfigured({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildSmtpPublicConfig,
    });

    assertTenantMessageMatch(ctx, message, this.channel);
    const payload = prepareSmtpPayload(config, message);
    const transport = ctx.smtpTransport ?? this.defaultTransport;

    try {
      const sent = await transport.sendMail(config, payload);
      if (sent.accepted.length === 0) {
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient: payload.to,
          providerMessageId: sent.messageId || null,
          errorCode: 'PROVIDER_REJECTED',
          errorMessage: sent.response || 'SMTP recipient rejected',
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }

      return {
        ok: true,
        status: 'sent',
        channel: this.channel,
        providerKey: this.providerKey,
        recipient: payload.to,
        providerMessageId: sent.messageId || null,
        retryable: false,
        metadata: { response: sent.response },
        timestamp: nowIso(ctx),
      };
    } catch (error) {
      return {
        ok: false,
        status: 'failed' as const,
        channel: this.channel,
        providerKey: this.providerKey,
        recipient: payload.to,
        providerMessageId: null,
        errorCode: 'PROVIDER_NETWORK_ERROR',
        errorMessage: error instanceof Error ? error.message : 'SMTP delivery failed',
        retryable: true,
        timestamp: nowIso(ctx),
      };
    }
  }

  async sendBatch(
    ctx: NotificationExecutionContext,
    messages: readonly NotificationMessage[],
  ): Promise<NotificationBatchResult> {
    assertExternalProviderConfigured({
      ctx,
      providerKey: this.providerKey,
      validate: (raw) => this.validateConfig(raw),
      buildPublicConfig: buildSmtpPublicConfig,
    });

    const results = await runWithConcurrency(messages, 3, async (msg) => {
      try {
        return await this.send(ctx, msg);
      } catch (error) {
        return {
          ok: false,
          status: 'failed' as const,
          channel: this.channel,
          providerKey: this.providerKey,
          recipient: msg.to,
          providerMessageId: null,
          errorCode: error instanceof ValidationError ? error.code : 'ERR_VALIDATION_FAILED',
          errorMessage: error instanceof Error ? error.message : 'Invalid SMTP email message',
          retryable: false,
          timestamp: nowIso(ctx),
        };
      }
    });

    return summarizeBatch(this.channel, this.providerKey, results);
  }
}
