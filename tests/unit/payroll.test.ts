import { describe, expect, it } from 'vitest';
import { calculateNetPay, escapeCsvCell } from '../../packages/shared/src/index';

describe('Configurable HR Payroll & Safe CSV Escaping', () => {
  it('computes net pay with exact integer-cent precision', () => {
    const res = calculateNetPay({
      basicSalary: 4200.5,
      allowances: 650.25,
      deductions: 512.75,
    });
    expect(res.grossPay).toBe(4850.75);
    expect(res.netPay).toBe(4338);
  });

  it('rejects deductions exceeding gross pay', () => {
    expect(() =>
      calculateNetPay({ basicSalary: 1000, allowances: 100, deductions: 1200 }),
    ).toThrow(RangeError);
  });

  it('guards against CSV formula injection and properly quotes commas/quotes', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell('+233244123456')).toBe("'+233244123456");
    expect(escapeCsvCell('Mensah, Kofi')).toBe('"Mensah, Kofi"');
    expect(escapeCsvCell('Plain Text')).toBe('Plain Text');
  });
});
