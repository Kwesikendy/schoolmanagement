'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { CreditCard, Plus, Receipt, RotateCcw } from 'lucide-react';
import { formatCurrencyGHS } from '@school360/shared';
import {
  createFeeStructureAction,
  issueInvoiceAction,
  recordAdjustmentAction,
  recordPaymentAction,
  type FinanceActionState,
} from './actions';

const empty: FinanceActionState = {};

interface InvoiceRow {
  id: string;
  invoice_number: string;
  student_name: string;
  admission_number: string;
  total_amount: string;
  gross_paid: string;
  balance_due: string;
  due_date: string;
  status: string;
}

interface PaymentRow {
  id: string;
  receipt_number: string;
  invoice_number: string;
  student_name: string;
  amount: string;
  payment_method: string;
  provider_reference: string | null;
  paid_at: string;
}

interface StructureRow {
  id: string;
  name: string;
  category_name: string;
  class_name: string | null;
  amount: string;
  currency: string;
}

export function FinanceWorkspace({
  invoices,
  payments,
  structures,
  categories,
  classes,
  students,
  canSetup,
  canCollect,
  canReconcile,
}: {
  invoices: InvoiceRow[];
  payments: PaymentRow[];
  structures: StructureRow[];
  categories: Array<{ id: string; code: string; name: string }>;
  classes: Array<{ id: string; name: string }>;
  students: Array<{ id: string; label: string }>;
  canSetup: boolean;
  canCollect: boolean;
  canReconcile: boolean;
}) {
  const [tab, setTab] = useState<'invoices' | 'ledger' | 'structures'>('invoices');
  const [idemKey, setIdemKey] = useState(() => `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const [invState, invAction, invPending] = useActionState(issueInvoiceAction, empty);
  const [payState, payAction, payPending] = useActionState(recordPaymentAction, empty);
  const [adjState, adjAction, adjPending] = useActionState(recordAdjustmentAction, empty);
  const [fsState, fsAction, fsPending] = useActionState(createFeeStructureAction, empty);

  return (
    <div className="space-y-6">
      <div className="neu-track" role="tablist" aria-label="Finance sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'invoices'}
          onClick={() => setTab('invoices')}
          className={`neu-tab ${tab === 'invoices' ? 'neu-tab-active' : ''}`}
        >
          Invoices &amp; Collection
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ledger'}
          onClick={() => setTab('ledger')}
          className={`neu-tab ${tab === 'ledger' ? 'neu-tab-active' : ''}`}
        >
          Immutable Payment Ledger
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'structures'}
          onClick={() => setTab('structures')}
          className={`neu-tab ${tab === 'structures' ? 'neu-tab-active' : ''}`}
        >
          Fee Structures
        </button>
      </div>

      {tab === 'invoices' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {(canSetup || canCollect) && students.length > 0 && categories.length > 0 && (
              <form action={invAction} className="neu-raised space-y-4 p-6">
                <h2 className="text-base font-bold text-navy-950">Issue Student Invoice</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Student</label>
                    <select name="student_id" defaultValue={students[0]?.id} className="field-input">
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Fee Category</label>
                    <select name="fee_category_id" defaultValue={categories[0]?.id} className="field-input">
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Due Date</label>
                    <input name="due_date" type="date" required defaultValue={new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10)} className="field-input" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Description</label>
                    <input name="description" required placeholder="e.g. Term 1 Tuition & Lab Fee" className="field-input" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Amount (GHS)</label>
                    <input name="amount" type="number" step="0.01" min="0.01" required placeholder="1500.00" className="field-input" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Discount (GHS)</label>
                    <input name="discount_amount" type="number" step="0.01" min="0" defaultValue="0" className="field-input" />
                  </div>
                </div>
                {invState.error && <p className="text-xs font-medium text-danger">{invState.error}</p>}
                {invState.ok && <p className="text-xs font-medium text-success">{invState.message}</p>}
                <button type="submit" disabled={invPending} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                  <Plus className="size-3.5" /> {invPending ? 'Issuing...' : 'Issue Invoice'}
                </button>
              </form>
            )}

            {canCollect && invoices.length > 0 && (
              <form
                action={payAction}
                onSubmit={() => setTimeout(() => setIdemKey(`pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`), 500)}
                className="neu-raised space-y-4 p-6"
              >
                <input type="hidden" name="idempotency_key" value={idemKey} />
                <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                  <CreditCard className="size-4 text-brand-600" /> Record Fee Payment
                </h2>
                <p className="text-xs text-slate-600">
                  Supports full and partial payments. Protected by unique idempotency keys and an immutable PostgreSQL ledger.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Invoice</label>
                    <select name="invoice_id" defaultValue={invoices[0]?.id} className="field-input">
                      {invoices.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.invoice_number} - {i.student_name} (Bal: {formatCurrencyGHS(Number(i.balance_due))})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Amount Paid (GHS)</label>
                    <input name="amount" type="number" step="0.01" min="0.01" required placeholder="500.00" className="field-input" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Payment Method</label>
                    <select name="payment_method" defaultValue="mtn_momo" className="field-input">
                      <option value="mtn_momo">MTN Mobile Money</option>
                      <option value="telecel_cash">Telecel Cash</option>
                      <option value="at_money">AT Money</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="cash">Cash (Bursar Desk)</option>
                      <option value="paystack">Paystack Online</option>
                      <option value="cheque">Cheque</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-navy-900">Transaction / Slip Reference</label>
                    <input name="provider_reference" placeholder="e.g. MOMO-TX-994821" className="field-input" />
                  </div>
                </div>
                {payState.error && <p className="text-xs font-medium text-danger">{payState.error}</p>}
                {payState.ok && <p className="text-xs font-medium text-success">{payState.message}</p>}
                <button type="submit" disabled={payPending} className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-500 disabled:opacity-60">
                  <Receipt className="size-3.5" /> {payPending ? 'Recording...' : 'Record Payment & Issue Receipt'}
                </button>
              </form>
            )}
          </div>

          <section className="neu-raised p-6">
            <h2 className="mb-4 text-base font-bold text-navy-950">Student Invoices ({invoices.length})</h2>
            {invoices.length === 0 ? (
              <p className="text-sm text-slate-600">No invoices issued yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 font-semibold">Invoice #</th>
                      <th className="py-2 font-semibold">Student</th>
                      <th className="py-2 text-right font-semibold">Total</th>
                      <th className="py-2 text-right font-semibold">Paid</th>
                      <th className="py-2 text-right font-semibold">Balance Due</th>
                      <th className="py-2 font-semibold">Due Date</th>
                      <th className="py-2 text-right font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/50">
                    {invoices.map((i) => (
                      <tr key={i.id}>
                        <td className="py-2.5 font-mono text-xs text-slate-700">{i.invoice_number}</td>
                        <td className="py-2.5 font-medium text-navy-950">{i.student_name}</td>
                        <td className="py-2.5 text-right font-mono">{formatCurrencyGHS(Number(i.total_amount))}</td>
                        <td className="py-2.5 text-right font-mono text-success">{formatCurrencyGHS(Number(i.gross_paid))}</td>
                        <td className="py-2.5 text-right font-mono font-semibold text-navy-950">
                          {formatCurrencyGHS(Number(i.balance_due))}
                        </td>
                        <td className="py-2.5 font-mono text-xs text-slate-600">{i.due_date}</td>
                        <td className="py-2.5 text-right">
                          <span
                            className={`font-mono text-xs font-semibold uppercase ${
                              i.status === 'paid'
                                ? 'text-success'
                                : i.status === 'partially_paid'
                                  ? 'text-warning'
                                  : 'text-brand-600'
                            }`}
                          >
                            {i.status.replace('_', ' ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="space-y-6">
          <section className="neu-raised p-6">
            <h2 className="mb-4 text-base font-bold text-navy-950">Immutable Payment Receipts ({payments.length})</h2>
            {payments.length === 0 ? (
              <p className="text-sm text-slate-600">No payments recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 font-semibold">Receipt #</th>
                      <th className="py-2 font-semibold">Invoice #</th>
                      <th className="py-2 font-semibold">Student</th>
                      <th className="py-2 font-semibold">Method</th>
                      <th className="py-2 text-right font-semibold">Amount</th>
                      <th className="py-2 text-right font-semibold">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/50">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 font-mono text-xs font-semibold text-navy-950">{p.receipt_number}</td>
                        <td className="py-2.5 font-mono text-xs text-slate-600">{p.invoice_number}</td>
                        <td className="py-2.5 text-navy-950">{p.student_name}</td>
                        <td className="py-2.5 text-xs uppercase text-slate-600">{p.payment_method.replace('_', ' ')}</td>
                        <td className="py-2.5 text-right font-mono font-semibold text-success">
                          {formatCurrencyGHS(Number(p.amount))}
                        </td>
                        <td className="py-2.5 text-right">
                          <Link
                            href={`/finance/receipt/${p.id}`}
                            className="neu-pill inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-navy-950"
                          >
                            <Receipt className="size-3.5" /> Print
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {canReconcile && invoices.length > 0 && (
            <form action={adjAction} className="neu-raised space-y-4 p-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                <RotateCcw className="size-4 text-brand-600" /> Record Refund, Reversal, or Scholarship Adjustment
              </h2>
              <p className="text-xs text-slate-600">
                Completed payments cannot be deleted. Record an auditable adjustment entry instead.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <select name="invoice_id" defaultValue={invoices[0]?.id} className="field-input">
                  {invoices.map((i) => (
                    <option key={i.id} value={i.id}>{i.invoice_number} - {i.student_name}</option>
                  ))}
                </select>
                <select name="adjustment_type" defaultValue="scholarship" className="field-input">
                  <option value="scholarship">Scholarship Credit</option>
                  <option value="discount">Discount Credit</option>
                  <option value="refund">Refund</option>
                  <option value="reversal">Payment Reversal</option>
                </select>
                <input name="amount" type="number" step="0.01" min="0.01" required placeholder="Amount (GHS)" className="field-input" />
                <input name="reason" required placeholder="Auditable reason" className="field-input" />
              </div>
              {adjState.error && <p className="text-xs font-medium text-danger">{adjState.error}</p>}
              {adjState.ok && <p className="text-xs font-medium text-success">{adjState.message}</p>}
              <button type="submit" disabled={adjPending} className="rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                {adjPending ? 'Recording...' : 'Record Adjustment'}
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'structures' && (
        <div className="space-y-6">
          {canSetup && categories.length > 0 && (
            <form action={fsAction} className="neu-raised space-y-4 p-6">
              <h2 className="text-base font-bold text-navy-950">Create Fee Structure</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <input name="name" required placeholder="e.g. JHS 1 Termly Tuition" className="field-input" />
                <select name="fee_category_id" defaultValue={categories[0]?.id} className="field-input">
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <select name="class_id" defaultValue="" className="field-input">
                  <option value="">All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input name="amount" type="number" step="0.01" min="0.01" required placeholder="Amount (GHS)" className="field-input" />
              </div>
              {fsState.error && <p className="text-xs font-medium text-danger">{fsState.error}</p>}
              {fsState.ok && <p className="text-xs font-medium text-success">{fsState.message}</p>}
              <button type="submit" disabled={fsPending} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                <Plus className="size-3.5" /> {fsPending ? 'Saving...' : 'Save Fee Structure'}
              </button>
            </form>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-4 text-base font-bold text-navy-950">Configured Fee Structures ({structures.length})</h2>
            {structures.length === 0 ? (
              <p className="text-sm text-slate-600">No fee structures created yet.</p>
            ) : (
              <div className="divide-y divide-slate-300/60">
                {structures.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="font-semibold text-navy-950">{s.name}</p>
                      <p className="text-xs text-slate-600">
                        {s.category_name} | {s.class_name ?? 'All Classes'}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-navy-950">
                      {formatCurrencyGHS(Number(s.amount))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
