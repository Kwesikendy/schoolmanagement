'use client';

import { useActionState, useState } from 'react';
import { Briefcase, CalendarClock, CheckCircle2, XCircle } from 'lucide-react';
import { formatCurrencyGHS } from '@school360/shared';
import {
  reviewLeaveAction,
  runPayrollEntryAction,
  submitLeaveRequestAction,
  type HrState,
} from './actions';

const empty: HrState = {};

export function HrWorkspace({
  staff,
  leaves,
  payroll,
  canManageLeave,
  canApproveLeave,
  canViewPayroll,
  canRunPayroll,
}: {
  staff: Array<{ id: string; label: string }>;
  leaves: Array<{ id: string; staff_name: string; leave_type: string; start_date: string; end_date: string; reason: string; status: string }>;
  payroll: Array<{ id: string; staff_name: string; period_label: string; basic_salary: string; allowances: string; deductions: string; net_pay: string; status: string }>;
  canManageLeave: boolean;
  canApproveLeave: boolean;
  canViewPayroll: boolean;
  canRunPayroll: boolean;
}) {
  const [tab, setTab] = useState<'leave' | 'payroll'>('leave');
  const [leaveState, leaveAction, leavePending] = useActionState(submitLeaveRequestAction, empty);
  const [payState, payAction, payPending] = useActionState(runPayrollEntryAction, empty);

  return (
    <div className="space-y-6">
      <div className="neu-track" role="tablist" aria-label="HR and Payroll sections">
        <button type="button" role="tab" aria-selected={tab === 'leave'} onClick={() => setTab('leave')} className={`neu-tab ${tab === 'leave' ? 'neu-tab-active' : ''}`}>
          Leave Management ({leaves.length})
        </button>
        {canViewPayroll && (
          <button type="button" role="tab" aria-selected={tab === 'payroll'} onClick={() => setTab('payroll')} className={`neu-tab ${tab === 'payroll' ? 'neu-tab-active' : ''}`}>
            Payroll &amp; Payslips ({payroll.length})
          </button>
        )}
      </div>

      {tab === 'leave' && (
        <div className="space-y-6">
          {canManageLeave && staff.length > 0 && (
            <form action={leaveAction} className="neu-raised space-y-4 p-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                <CalendarClock className="size-4 text-brand-600" /> Submit Staff Leave Request
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <select name="staff_id" defaultValue={staff[0]?.id} className="field-input">
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
                <select name="leave_type" defaultValue="annual" className="field-input">
                  <option value="annual">Annual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="maternity">Maternity Leave</option>
                  <option value="paternity">Paternity Leave</option>
                  <option value="study">Study Leave</option>
                  <option value="unpaid">Unpaid Leave</option>
                </select>
                <input name="start_date" type="date" required className="field-input" />
                <input name="end_date" type="date" required className="field-input" />
                <input name="reason" required placeholder="Reason / coverage plan" className="field-input sm:col-span-2 lg:col-span-3" />
                <button type="submit" disabled={leavePending} className="rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white">
                  {leavePending ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
              {leaveState.error && <p className="text-xs text-danger">{leaveState.error}</p>}
              {leaveState.ok && <p className="text-xs text-success">{leaveState.message}</p>}
            </form>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-3 text-base font-bold text-navy-950">Leave Requests</h2>
            {leaves.length === 0 ? (
              <p className="text-sm text-slate-600">No leave requests recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-300/60 text-sm">
                {leaves.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold text-navy-950">
                        {l.staff_name} ({l.leave_type})
                      </p>
                      <p className="text-xs text-slate-600">{l.start_date} to {l.end_date} | {l.reason}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs uppercase text-brand-600">{l.status}</span>
                      {canApproveLeave && l.status === 'pending' && (
                        <>
                          <form action={reviewLeaveAction}>
                            <input type="hidden" name="leave_id" value={l.id} />
                            <input type="hidden" name="decision" value="approved" />
                            <button type="submit" className="neu-pill inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-success">
                              <CheckCircle2 className="size-3.5" /> Approve
                            </button>
                          </form>
                          <form action={reviewLeaveAction}>
                            <input type="hidden" name="leave_id" value={l.id} />
                            <input type="hidden" name="decision" value="rejected" />
                            <button type="submit" className="neu-pill inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-danger">
                              <XCircle className="size-3.5" /> Reject
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'payroll' && canViewPayroll && (
        <div className="space-y-6">
          {canRunPayroll && staff.length > 0 && (
            <form action={payAction} className="neu-raised space-y-4 p-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                <Briefcase className="size-4 text-brand-600" /> Process Staff Payslip (Configurable Deductions)
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <select name="staff_id" defaultValue={staff[0]?.id} className="field-input">
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
                <input name="period_label" required defaultValue={new Date().toISOString().slice(0, 7)} placeholder="e.g. 2026-12" className="field-input" />
                <input name="basic_salary" type="number" step="0.01" min={0} required placeholder="Basic (GHS)" className="field-input" />
                <input name="allowances" type="number" step="0.01" min={0} defaultValue={0} placeholder="Allowances (GHS)" className="field-input" />
                <input name="deductions" type="number" step="0.01" min={0} defaultValue={0} placeholder="Deductions (SSNIT/PAYE)" className="field-input" />
              </div>
              {payState.error && <p className="text-xs text-danger">{payState.error}</p>}
              {payState.ok && <p className="text-xs text-success">{payState.message}</p>}
              <button type="submit" disabled={payPending} className="rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white">
                {payPending ? 'Calculating...' : 'Calculate & Save Payslip'}
              </button>
            </form>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-3 text-base font-bold text-navy-950">Processed Payroll Register</h2>
            {payroll.length === 0 ? (
              <p className="text-sm text-slate-600">No payroll records processed yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 font-semibold">Period</th>
                      <th className="py-2 font-semibold">Employee</th>
                      <th className="py-2 text-right font-semibold">Basic</th>
                      <th className="py-2 text-right font-semibold">Allowances</th>
                      <th className="py-2 text-right font-semibold">Deductions</th>
                      <th className="py-2 text-right font-semibold">Net Pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/50">
                    {payroll.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 font-mono text-xs text-slate-600">{p.period_label}</td>
                        <td className="py-2.5 font-medium text-navy-950">{p.staff_name}</td>
                        <td className="py-2.5 text-right font-mono">{formatCurrencyGHS(Number(p.basic_salary))}</td>
                        <td className="py-2.5 text-right font-mono text-success">{formatCurrencyGHS(Number(p.allowances))}</td>
                        <td className="py-2.5 text-right font-mono text-danger">{formatCurrencyGHS(Number(p.deductions))}</td>
                        <td className="py-2.5 text-right font-mono font-bold text-navy-950">{formatCurrencyGHS(Number(p.net_pay))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
