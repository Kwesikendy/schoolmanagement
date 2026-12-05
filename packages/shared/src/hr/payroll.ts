export interface PayrollCalculationResult {
  basicSalary: number;
  allowances: number;
  grossPay: number;
  deductions: number;
  netPay: number;
}

function toMinor(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError('Payroll amounts must be non-negative finite numbers');
  }
  return Math.round(value * 100);
}

/**
 * Configurable integer-cent payroll calculation.
 * Never hardcodes one universal tax or statutory deduction percentage.
 */
export function calculateNetPay(input: {
  basicSalary: number;
  allowances: number;
  deductions: number;
}): PayrollCalculationResult {
  const basic = toMinor(input.basicSalary);
  const allow = toMinor(input.allowances);
  const gross = basic + allow;
  const deduct = toMinor(input.deductions);
  if (deduct > gross) {
    throw new RangeError('Total deductions cannot exceed gross pay');
  }
  const net = gross - deduct;
  return {
    basicSalary: basic / 100,
    allowances: allow / 100,
    grossPay: gross / 100,
    deductions: deduct / 100,
    netPay: net / 100,
  };
}

/**
 * Escapes a single CSV cell and guards against spreadsheet formula injection
 * (=, +, -, @, tab, CR) before quoting.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
