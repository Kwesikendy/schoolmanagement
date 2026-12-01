import { describe, expect, it } from 'vitest';
import { calculateInvoiceBalance } from '../../packages/shared/src/index';

describe('Financial Ledger Balance Calculations (Integer-Cent Precision)', () => {
  it('handles partial payments with exact decimal precision', () => {
    const res = calculateInvoiceBalance({
      totalAmount: 1200.75,
      completedPayments: [450.25, 300.5],
    });
    expect(res.grossPaid).toBe(750.75);
    expect(res.balanceDue).toBe(450);
    expect(res.overpayment).toBe(0);
    expect(res.status).toBe('partially_paid');
  });

  it('marks invoice as paid when payments and scholarships cover total', () => {
    const res = calculateInvoiceBalance({
      totalAmount: 1500,
      completedPayments: [1000],
      extraCredits: [500],
    });
    expect(res.balanceDue).toBe(0);
    expect(res.status).toBe('paid');
  });

  it('re-opens balance when a refund or reversal adjustment is recorded', () => {
    const res = calculateInvoiceBalance({
      totalAmount: 1000,
      completedPayments: [1000],
      refundsAndReversals: [250],
    });
    expect(res.netPaid).toBe(750);
    expect(res.balanceDue).toBe(250);
    expect(res.status).toBe('partially_paid');
  });

  it('tracks overpayment without negative balance due', () => {
    const res = calculateInvoiceBalance({
      totalAmount: 800,
      completedPayments: [950],
    });
    expect(res.balanceDue).toBe(0);
    expect(res.overpayment).toBe(150);
    expect(res.status).toBe('paid');
  });
});
