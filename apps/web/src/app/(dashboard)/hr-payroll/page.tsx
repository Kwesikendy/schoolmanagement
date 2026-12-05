import { redirect } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { HrWorkspace } from './hr-workspace';

export const dynamic = 'force-dynamic';

export default async function HrPayrollPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['staff.view', 'hr.leave.approve', 'payroll.view', 'payroll.run'])) {
    return (
      <div className="neu-raised max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-bold">403 - Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to access HR and payroll.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const canViewPayroll = hasAnyPerm(session, ['payroll.view', 'payroll.run']);

  const [staffRes, leavesRes, payrollRes] = await Promise.all([
    pool.query<{ id: string; staff_number: string; first_name: string; last_name: string; designation: string }>(
      'SELECT id, staff_number, first_name, last_name, designation FROM public.staff WHERE school_id = $1 AND deleted_at IS NULL ORDER BY first_name ASC',
      [schoolId],
    ),
    pool.query<{ id: string; staff_name: string; leave_type: string; start_date: string; end_date: string; reason: string; status: string }>(
      `SELECT l.id, (s.first_name || ' ' || s.last_name) AS staff_name, l.leave_type,
              l.start_date::text, l.end_date::text, l.reason, l.status
         FROM public.leave_requests l
         JOIN public.staff s ON s.id = l.staff_id
        WHERE l.school_id = $1
        ORDER BY l.created_at DESC LIMIT 30`,
      [schoolId],
    ),
    canViewPayroll
      ? pool.query<{ id: string; staff_name: string; period_label: string; basic_salary: string; allowances: string; deductions: string; net_pay: string; status: string }>(
          `SELECT p.id, (s.first_name || ' ' || s.last_name) AS staff_name, p.period_label,
                  p.basic_salary::text, p.allowances::text, p.deductions::text, p.net_pay::text, p.status
             FROM public.payroll_records p
             JOIN public.staff s ON s.id = p.staff_id
            WHERE p.school_id = $1
            ORDER BY p.period_label DESC, s.first_name ASC LIMIT 50`,
          [schoolId],
        )
      : Promise.resolve({ rows: [] }),
  ]);

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-300/70 pb-4">
        <h1 className="text-2xl font-bold text-navy-950">HR &amp; Payroll</h1>
        <p className="mt-1 text-sm text-slate-600">
          Leave workflows and permission-restricted payroll processing for {session.activeSchool.schoolName}.
        </p>
      </header>

      <HrWorkspace
        staff={staffRes.rows.map((s) => ({
          id: s.id,
          label: `${s.staff_number} - ${s.first_name} ${s.last_name} (${s.designation})`,
        }))}
        leaves={leavesRes.rows}
        payroll={payrollRes.rows}
        canManageLeave={hasAnyPerm(session, ['staff.manage', 'hr.leave.approve'])}
        canApproveLeave={hasAnyPerm(session, ['hr.leave.approve'])}
        canViewPayroll={canViewPayroll}
        canRunPayroll={hasAnyPerm(session, ['payroll.run'])}
      />
    </div>
  );
}
