import { CURRENCY_METADATA, type CurrencyCode, DEFAULT_CURRENCY } from '../constants/ghana';
import { ValidationError } from '../errors/app-errors';

function isSupportedCurrency(code: string): code is CurrencyCode {
  return code in CURRENCY_METADATA;
}

/**
 * Formats a numeric or decimal string amount with deterministic currency grouping.
 * Example: formatCurrencyGHS(1250) => "GH₵ 1,250.00"
 * Example: formatCurrencyGHS(-45.5) => "-GH₵ 45.50"
 */
export function formatCurrencyGHS(amount: number | string, currency: string = DEFAULT_CURRENCY): string {
  const normalizedCurrency = currency.trim().toUpperCase();
  const parsed = typeof amount === 'number' ? amount : Number(amount.trim());

  if (typeof amount === 'string' && amount.trim().length === 0) {
    throw new ValidationError('Monetary amount cannot be empty', [
      { field: 'amount', reason: 'Empty numeric string' },
    ]);
  }
  if (!Number.isFinite(parsed)) {
    throw new ValidationError('Invalid monetary amount', [
      { field: 'amount', reason: 'Amount must be a finite number' },
    ]);
  }

  const meta = isSupportedCurrency(normalizedCurrency)
    ? CURRENCY_METADATA[normalizedCurrency]
    : { code: normalizedCurrency, symbol: normalizedCurrency, decimals: 2 };

  const factor = 10 ** meta.decimals;
  const rounded =
    Math.abs(parsed) < 1
      ? (Math.sign(parsed) * Math.round(Math.abs(parsed) * factor)) / factor
      : parsed;
  const normalized = rounded === 0 ? 0 : rounded;

  const absFormatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(Math.abs(normalized));

  const sign = normalized < 0 && /[1-9]/.test(absFormatted) ? '-' : '';
  return `${sign}${meta.symbol} ${absFormatted}`;
}
