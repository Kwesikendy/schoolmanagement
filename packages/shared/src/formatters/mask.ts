export interface MaskSensitiveIdOptions {
  visibleStart?: number;
  visibleEnd?: number;
  maskChar?: string;
}

/**
 * Masks statutory identifiers (Ghana Card, NHIS, SSNIT, TIN) for UI/log display.
 * Defaults: visibleStart = 0, visibleEnd = 4, maskChar = '*'
 * Example: maskSensitiveId("GHA-123456789-0") => "***********89-0"
 * Example: maskSensitiveId("GHA-123456789-0", { visibleStart: 4, visibleEnd: 2 }) => "GHA-*********-0"
 */
export function maskSensitiveId(
  val: string | null | undefined,
  options: MaskSensitiveIdOptions = {},
): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (!trimmed) return '';

  const maskChar = options.maskChar ?? '*';
  const visibleStart = Math.max(0, options.visibleStart ?? 0);
  const visibleEnd = Math.max(0, options.visibleEnd ?? 4);

  if (trimmed.length <= visibleStart + visibleEnd || trimmed.length <= 4) {
    return maskChar.repeat(trimmed.length);
  }

  const start = trimmed.slice(0, visibleStart);
  const end = visibleEnd > 0 ? trimmed.slice(-visibleEnd) : '';
  const maskedCount = trimmed.length - visibleStart - visibleEnd;

  return `${start}${maskChar.repeat(maskedCount)}${end}`;
}
