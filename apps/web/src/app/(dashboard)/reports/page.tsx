import { redirect } from 'next/navigation';
import { Download, ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { getSchoolQuotaUsage } from '@/lib/quotas';
import { AnalyticsCharts } from './analytics-charts';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['analytics.view', 'reports.export', 'school.settings.view'])) {
    return (
      <div className="neu-raised max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-bold">403 - Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view analytics and reports.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [quota, enrollmentRes, financeRes, attRes, scoresRes] = await Promise.all([
    getSchoolQuotaUsage(schoolId),
    pool.query<{ name: string; students: string }>(
      `SELECT COALESCE(c.name, 'Unassigned') AS name, count(s.id)::text AS students
         FROM public.students s
         LEFT JOIN public.classes c ON c.id = s.current_class_id
        WHERE s.school_id = $1 AND s.deleted_at IS NULL
        GROUP BY COALESCE(c.name, 'Unassigned')
        ORDER BY name ASC`,
      [schoolId],
    ),
    pool.query<{ billed: string; collected: string; outstanding: string }>(
      `SELECT COALESCE(SUM(total_amount), 0)::text AS billed,
              COALESCE(SUM(gross_paid - refunded_amount), 0)::text AS collected,
              COALESCE(SUM(balance_due), 0)::text AS outstanding
         FROM public.v_invoice_balances
        WHERE school_id = $1`,
      [schoolId],
    ),
    pool.query<{ status: string; count: string }>(
      `SELECT status, count(*)::text AS count
         FROM public.attendance_records
        WHERE school_id = $1
        GROUP BY status
        ORDER BY status ASC`,
      [schoolId],
    ),
    pool.query<{ subject: string; average: string }>(
      `SELECT sub.code AS subject, ROUND(AVG(ss.total_score), 2)::text AS average
         FROM public.student_scores ss
         JOIN public.subjects sub ON sub.id = ss.subject_id
        WHERE ss.school_id = $1
        GROUP BY sub.code
        ORDER BY sub.code ASC`,
      [schoolId],
    ),
  ]);

  const fin = financeRes.rows[0] ?? { billed: '0', collected: '0', outstanding: '0' };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-300/70 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-950">Analytics &amp; Reporting</h1>
          <p className="mt-1 text-sm text-slate-600">
            Live database-backed visualizations, subscription quota usage, and CSV data exports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { type: 'students', label: 'Students CSV', show: hasAnyPerm(session, ['reports.export', 'students.view']) },
            { type: 'finance', label: 'Finance CSV', show: hasAnyPerm(session, ['finance.view']) },
            { type: 'attendance', label: 'Attendance CSV', show: hasAnyPerm(session, ['attendance.view']) },
            { type: 'scores', label: 'Exam Scores CSV', show: hasAnyPerm(session, ['results.view']) },
          ]
            .filter((x) => x.show)
            .map((btn) => (
              <a
                key={btn.type}
                href={`/api/v1/reports/export?type=${btn.type}`}
                className="neu-pill inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-950"
              >
                <Download className="size-3.5 text-brand-600" /> {btn.label}
              </a>
            ))}
        </div>
      </header>

      <section className="neu-raised flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="font-mono text-xs font-semibold text-brand-600 uppercase">
            Subscription Plan: {quota.planName} ({quota.subscriptionStatus})
          </p>
          <p className="mt-1 text-sm text-slate-700">
            Students: <strong className="font-mono text-navy-950">{quota.studentsUsed}</strong> /{' '}
            <span className="font-mono">{quota.maxStudents ?? 'Unlimited'}</span>
            {' | '}
            Campuses: <strong className="font-mono text-navy-950">{quota.campusesUsed}</strong> /{' '}
            <span className="font-mono">{quota.maxCampuses ?? 'Unlimited'}</span>
          </p>
        </div>
        {(quota.studentLimitReached || quota.campusLimitReached) && (
          <span className="rounded-lg bg-amber-100 px-3 py-1 text-xs font-semibold text-warning">
            Plan quota reached - upgrade plan in Platform Console
          </span>
        )}
      </section>

      <AnalyticsCharts
        enrollmentByClass={enrollmentRes.rows.map((r) => ({ name: r.name, students: Number(r.students) }))}
        financeBreakdown={[
          { label: 'Billed', amount: Number(fin.billed) },
          { label: 'Collected', amount: Number(fin.collected) },
          { label: 'Outstanding', amount: Number(fin.outstanding) },
        ]}
        attendanceBreakdown={attRes.rows.map((r) => ({ status: r.status, count: Number(r.count) }))}
        subjectPerformance={scoresRes.rows.map((r) => ({ subject: r.subject, average: Number(r.average) }))}
      />
    </div>
  );
}
