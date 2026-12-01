import { type CanonicalErrorCode, ERROR_HTTP_STATUS_MAP } from './error-codes';

export interface ErrorDetail {
  field?: string;
  reason: string;
  code?: string;
}

export interface AppErrorOptions {
  code: CanonicalErrorCode;
  message: string;
  statusCode?: number;
  details?: ErrorDetail[];
  cause?: unknown;
}

export class AppError extends Error {
  readonly code: CanonicalErrorCode;
  readonly statusCode: number;
  readonly details: ErrorDetail[] | undefined;
  readonly isOperational = true;

  constructor(options: AppErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.code = options.code;
    this.statusCode = options.statusCode ?? ERROR_HTTP_STATUS_MAP[options.code];
    this.details = options.details;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  toJSON(): { code: CanonicalErrorCode; message: string; details?: ErrorDetail[] } {
    return {
      code: this.code,
      message: this.message,
      ...(this.details && this.details.length > 0 ? { details: this.details } : {}),
    };
  }
}

export class ValidationError extends AppError {
  constructor(
    message = 'Validation failed',
    details?: ErrorDetail[],
    statusCode: 400 | 422 = 400,
    cause?: unknown,
  ) {
    super({ code: 'ERR_VALIDATION_FAILED', message, statusCode, details, cause });
  }
}

export class AuthorizationError extends AppError {
  constructor(
    message = 'You do not have permission to perform this action',
    statusCode: 401 | 403 = 403,
    code: 'ERR_UNAUTHORIZED' | 'ERR_TOKEN_EXPIRED' | 'ERR_FORBIDDEN' = statusCode === 401
      ? 'ERR_UNAUTHORIZED'
      : 'ERR_FORBIDDEN',
    details?: ErrorDetail[],
  ) {
    super({ code, message, statusCode, details });
  }

  static unauthorized(message = 'Authentication required'): AuthorizationError {
    return new AuthorizationError(message, 401, 'ERR_UNAUTHORIZED');
  }

  static tokenExpired(message = 'Session token has expired'): AuthorizationError {
    return new AuthorizationError(message, 401, 'ERR_TOKEN_EXPIRED');
  }

  static forbidden(message = 'Forbidden', requiredPermission?: string): AuthorizationError {
    return new AuthorizationError(
      requiredPermission ? `Missing required permission: ${requiredPermission}` : message,
      403,
      'ERR_FORBIDDEN',
      requiredPermission ? [{ reason: `Required permission: ${requiredPermission}` }] : undefined,
    );
  }
}

export class TenantAccessError extends AppError {
  constructor(
    message = 'Access to the requested school tenant is denied',
    details?: ErrorDetail[],
  ) {
    super({ code: 'ERR_TENANT_ACCESS_DENIED', message, statusCode: 403, details });
  }
}

export class AccountSuspendedError extends AppError {
  constructor(
    message = 'Your account or school membership is suspended',
    details?: ErrorDetail[],
  ) {
    super({ code: 'ERR_ACCOUNT_SUSPENDED', message, statusCode: 403, details });
  }
}

export class ProviderNotConfiguredError extends AppError {
  readonly providerKey: string;
  readonly channel: 'payment' | 'notification';
  readonly missingKeys: string[];

  constructor(options: {
    providerKey: string;
    channel: 'payment' | 'notification';
    missingKeys?: string[];
    message?: string;
  }) {
    const missing = options.missingKeys ?? [];
    super({
      code: 'ERR_PROVIDER_NOT_CONFIGURED',
      statusCode: 503,
      message:
        options.message ??
        `${options.channel} provider "${options.providerKey}" is not configured`,
      details:
        missing.length > 0
          ? missing.map((k) => ({ field: k, reason: 'Missing or disabled configuration' }))
          : undefined,
    });
    this.providerKey = options.providerKey;
    this.channel = options.channel;
    this.missingKeys = missing;
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Resource', details?: ErrorDetail[]) {
    super({ code: 'ERR_NOT_FOUND', message: `${resource} not found`, statusCode: 404, details });
  }
}

export class ConflictError extends AppError {
  constructor(
    message = 'Resource conflict',
    code: 'ERR_CONFLICT' | 'ERR_IDEMPOTENCY_CONFLICT' | 'ERR_STALE_VERSION' = 'ERR_CONFLICT',
    details?: ErrorDetail[],
  ) {
    super({ code, message, statusCode: 409, details });
  }
}

export class InvitationExpiredError extends AppError {
  constructor(message = 'Invitation has expired or is no longer valid') {
    super({ code: 'ERR_INVITATION_EXPIRED', message, statusCode: 410 });
  }
}

export class RateLimitError extends AppError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds = 60, message = 'Too many requests. Please try again later.') {
    super({
      code: 'ERR_RATE_LIMITED',
      message,
      statusCode: 429,
      details: [{ reason: `Retry after ${retryAfterSeconds} seconds` }],
    });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
