export interface LedgerBalanceSummary {
  totalAmount: number;
  grossPaid: number;
  refundedAmount: number;
  extraCredits: number;
  netPaid: number;
  balanceDue: number;
  overpayment: number;
  status: 'issued' | 'partially_paid' | 'paid';
}

function toMinor(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError('Financial amounts must be non-negative finite numbers');
  }
  return Math.round(value * 100);
}

function fromMinor(minor: number): number {
  return Math.round(minor) / 100;
}

/**
 * Deterministic integer-cent financial balance calculation.
 * Never relies on floating-point subtraction or a manually editable balance field.
 */
export function calculateInvoiceBalance(input: {
  totalAmount: number;
  completedPayments: readonly number[];
  refundsAndReversals?: readonly number[];
  extraCredits?: readonly number[];
}): LedgerBalanceSummary {
  const totalMinor = toMinor(input.totalAmount);
  const grossPaidMinor = input.completedPayments.reduce((acc, p) => acc + toMinor(p), 0);
  const refundedMinor = (input.refundsAndReversals ?? []).reduce((acc, r) => acc + toMinor(r), 0);
  const creditsMinor = (input.extraCredits ?? []).reduce((acc, c) => acc + toMinor(c), 0);

  const netPaidMinor = Math.max(0, grossPaidMinor - refundedMinor);
  const effectiveDueMinor = Math.max(0, totalMinor - creditsMinor);
  const rawBalanceMinor = effectiveDueMinor - netPaidMinor;

  const balanceDueMinor = Math.max(0, rawBalanceMinor);
  const overpaymentMinor = rawBalanceMinor < 0 ? Math.abs(rawBalanceMinor) : 0;

  let status: LedgerBalanceSummary['status'] = 'issued';
  if (balanceDueMinor === 0 && effectiveDueMinor >= 0 && (netPaidMinor > 0 || creditsMinor >= totalMinor)) {
    status = 'paid';
  } else if (netPaidMinor > 0) {
    status = 'partially_paid';
  }

  return {
    totalAmount: fromMinor(totalMinor),
    grossPaid: fromMinor(grossPaidMinor),
    refundedAmount: fromMinor(refundedMinor),
    extraCredits: fromMinor(creditsMinor),
    netPaid: fromMinor(netPaidMinor),
    balanceDue: fromMinor(balanceDueMinor),
    overpayment: fromMinor(overpaymentMinor),
    status,
  };
}
