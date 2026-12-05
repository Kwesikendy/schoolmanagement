'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { calculateNetPay } from '@school360/shared';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

export interface HrState {
  ok?: boolean;
  message?: string;
  error?: string;
}

const leaveSchema = z
  .object({
    staff_id: z.string().uuid(),
    leave_type: z.enum(['annual', 'sick', 'maternity', 'paternity', 'study', 'unpaid']),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(4).max(400),
  })
  .refine((d) => d.end_date >= d.start_date, { message: 'End date must be on or after start date.' });

const payrollSchema = z.object({
  staff_id: z.string().uuid(),
  period_label: z.string().trim().min(3).max(40),
  basic_salary: z.coerce.number().min(0).max(1_000_000),
  allowances: z.coerce.number().min(0).max(1_000_000).default(0),
  deductions: z.coerce.number().min(0).max(1_000_000).default(0),
});

export async function submitLeaveRequestAction(_prev: HrState, formData: FormData): Promise<HrState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['staff.manage', 'hr.leave.approve'])) {
    return { error: 'Forbidden: staff management permission required.' };
  }

  const parsed = leaveSchema.safeParse({
    staff_id: String(formData.get('staff_id') ?? ''),
    leave_type: String(formData.get('leave_type') ?? 'annual'),
    start_date: String(formData.get('start_date') ?? ''),
    end_date: String(formData.get('end_date') ?? ''),
    reason: String(formData.get('reason') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid leave request.' };

  const schoolId = session.activeSchool.schoolId;
  const ins = await getPool().query<{ id: string }>(
    `INSERT INTO public.leave_requests (school_id, staff_id, leave_type, start_date, end_date, reason, status)
     VALUES ($1, $2, $3, $4::date, $5::date, $6, 'pending') RETURNING id`,
    [schoolId, parsed.data.staff_id, parsed.data.leave_type, parsed.data.start_date, parsed.data.end_date, parsed.data.reason],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'hr.leave_requested',
    resourceType: 'leave_request',
    resourceId: ins.rows[0]!.id,
  });

  revalidatePath('/hr-payroll');
  return { ok: true, message: 'Leave request submitted for approval.' };
}

export async function reviewLeaveAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.activeSchool || !hasAnyPerm(session, ['hr.leave.approve'])) return;

  const leaveId = String(formData.get('leave_id') ?? '');
  const decision = String(formData.get('decision') ?? '') === 'approved' ? 'approved' : 'rejected';
  if (!z.string().uuid().safeParse(leaveId).success) return;

  await getPool().query(
    `UPDATE public.leave_requests
        SET status = $3, reviewed_by = $4, reviewed_at = now()
      WHERE id = $1 AND school_id = $2`,
    [leaveId, session.activeSchool.schoolId, decision, session.userId],
  );
  await recordAudit({
    schoolId: session.activeSchool.schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: `hr.leave_${decision}`,
    resourceType: 'leave_request',
    resourceId: leaveId,
  });
  revalidatePath('/hr-payroll');
}

export async function runPayrollEntryAction(_prev: HrState, formData: FormData): Promise<HrState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['payroll.run'])) {
    return { error: 'Forbidden: payroll.run permission required.' };
  }

  const parsed = payrollSchema.safeParse({
    staff_id: String(formData.get('staff_id') ?? ''),
    period_label: String(formData.get('period_label') ?? ''),
    basic_salary: formData.get('basic_salary'),
    allowances: formData.get('allowances') || 0,
    deductions: formData.get('deductions') || 0,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid payroll input.' };

  let calc;
  try {
    calc = calculateNetPay({
      basicSalary: parsed.data.basic_salary,
      allowances: parsed.data.allowances,
      deductions: parsed.data.deductions,
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Payroll calculation error.' };
  }

  const schoolId = session.activeSchool.schoolId;
  const ins = await getPool().query<{ id: string }>(
    `INSERT INTO public.payroll_records
       (school_id, staff_id, period_label, basic_salary, allowances, deductions, net_pay, currency, status, approved_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'GHS', 'approved', $8)
     ON CONFLICT (school_id, staff_id, period_label)
     DO UPDATE SET basic_salary = EXCLUDED.basic_salary,
                   allowances = EXCLUDED.allowances,
                   deductions = EXCLUDED.deductions,
                   net_pay = EXCLUDED.net_pay,
                   approved_by = EXCLUDED.approved_by,
                   updated_at = now()
     RETURNING id`,
    [
      schoolId,
      parsed.data.staff_id,
      parsed.data.period_label,
      calc.basicSalary,
      calc.allowances,
      calc.deductions,
      calc.netPay,
      session.userId,
    ],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'payment',
    action: 'hr.payroll_processed',
    resourceType: 'payroll_record',
    resourceId: ins.rows[0]!.id,
    afterState: { period: parsed.data.period_label, net_pay: calc.netPay },
  });

  revalidatePath('/hr-payroll');
  return { ok: true, message: `Payroll saved for ${parsed.data.period_label} (Net Pay: GHS ${calc.netPay.toFixed(2)}).` };
}
