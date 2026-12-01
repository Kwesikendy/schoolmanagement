const SENSITIVE_KEY_PATTERN =
  /(password|passcode|secret|token|api[_-]?key|service[_-]?role|private[_-]?key|authorization|cookie|webhook[_-]?secret)/i;

const REDIRECT_CHECK_BASE_ORIGIN = 'https://school360.local';

function hasAsciiControlChars(value: string): boolean {
  return [...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

/** Sanitizes uploaded filenames to prevent path traversal and special-character issues. */
export function sanitizeStorageFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? 'file';
  const cleaned = base
    .replace(/\.\.+/g, '.')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 120)
    .replace(/^[._]+|[._]+$/g, '');
  if (cleaned.length === 0 || /^\.+$/.test(cleaned)) {
    return 'file';
  }
  return cleaned;
}

/** Prevents open-redirect vulnerabilities on ?next= parameters (allows same-origin relative paths only). */
export function sanitizeRedirectPath(
  next: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!next) return fallback;
  if (hasAsciiControlChars(next)) {
    return fallback;
  }
  const trimmed = next.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    hasAsciiControlChars(trimmed)
  ) {
    return fallback;
  }
  try {
    const resolved = new URL(trimmed, REDIRECT_CHECK_BASE_ORIGIN);
    if (resolved.origin !== REDIRECT_CHECK_BASE_ORIGIN) {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return trimmed;
}

/** Recursively redacts secret/credential fields before writing audit log snapshots. */
export function redactSensitiveKeys(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveKeys(item, depth + 1));
  }
  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = '[REDACTED]';
    } else {
      output[key] = redactSensitiveKeys(val, depth + 1);
    }
  }
  return output;
}
