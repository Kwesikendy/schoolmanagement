import { GHANA_PHONE_REGEX } from '../constants/ghana';
import { ValidationError } from '../errors/app-errors';

/**
 * Normalizes Ghanaian phone numbers into strict E.164 format (+233XXXXXXXXX).
 * Accepts: "0241234567", "024 123 4567", "233241234567", "+233241234567", "00233241234567".
 * Rejects malformed lengths, leading "+2330...", or non-Ghana numbers.
 */
export function normalizeGhanaPhone(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ValidationError('Phone number is required', [
      { field: 'phone_e164', reason: 'Phone number cannot be empty' },
    ]);
  }

  const stripped = trimmed.replace(/[\s\-().]/g, '');
  let candidate: string;

  if (stripped.startsWith('+233')) {
    candidate = stripped;
  } else if (stripped.startsWith('00233')) {
    candidate = `+${stripped.slice(2)}`;
  } else if (/^233\d{9}$/.test(stripped)) {
    candidate = `+${stripped}`;
  } else if (/^0[1-9]\d{8}$/.test(stripped)) {
    candidate = `+233${stripped.slice(1)}`;
  } else {
    throw new ValidationError('Phone number must be a valid Ghana number (+233XXXXXXXXX)', [
      { field: 'phone_e164', reason: 'Expected +233XXXXXXXXX or local 0XXXXXXXXX format' },
    ]);
  }

  if (!GHANA_PHONE_REGEX.test(candidate)) {
    throw new ValidationError('Phone number must match +233XXXXXXXXX', [
      { field: 'phone_e164', reason: 'Invalid subscriber digits after +233' },
    ]);
  }

  return candidate;
}

export function tryNormalizeGhanaPhone(input: string | null | undefined): string | null {
  if (!input || input.trim().length === 0) return null;
  try {
    return normalizeGhanaPhone(input);
  } catch {
    return null;
  }
}

export function isValidGhanaPhone(input: string): boolean {
  return tryNormalizeGhanaPhone(input) !== null;
}
