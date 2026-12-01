import { redirect } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  ClipboardCheck,
  ScrollText,
  Users,
} from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';

export const dynamic = 'force-dynamic';

export default async function SchoolDashboardPage() {
  const session = await requireSession();
  if (!session.activeSchool) {
    if (session.platformRoleKey) redirect('/platform');
    return (
      <div className="neu-raised max-w-lg p-6">
        <h1 className="text-lg font-bold text-navy-900">No active school workspace</h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account is not linked to an active school membership. Contact your school administrator.
        </p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [schoolRes, countsRes, termRes, attRes, auditRes] = await Promise.all([
    pool.query<{
      name: string;
      code: string;
      school_type: string;
      curriculum_framework: string;
      region: string;
      district: string | null;
      default_currency: string;
      timezone: string;
      motto: string | null;
    }>(
      `SELECT name, code, school_type, curriculum_framework, region, district, default_currency, timezone, motto
         FROM public.schools WHERE id = $1 AND deleted_at IS NULL`,
      [schoolId],
    ),
    pool.query<{
      campuses: string;
      classes: string;
      students: string;
      staff: string;
      exams: string;
      assignments: string;
    }>(
      `SELECT
        (SELECT count(*) FROM public.campuses WHERE school_id = $1 AND deleted_at IS NULL) AS campuses,
        (SELECT count(*) FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL) AS classes,
        (SELECT count(*) FROM public.students WHERE school_id = $1 AND deleted_at IS NULL) AS students,
        (SELECT count(*) FROM public.staff WHERE school_id = $1 AND deleted_at IS NULL) AS staff,
        (SELECT count(*) FROM public.examinations WHERE school_id = $1 AND deleted_at IS NULL) AS exams,
        (SELECT count(*) FROM public.assignments WHERE school_id = $1 AND deleted_at IS NULL) AS assignments`,
      [schoolId],
    ),
    pool.query<{ year_name: string; term_name: string; start_date: string; end_date: string }>(
      `SELECT ay.name AS year_name, at.name AS term_name, at.start_date::text, at.end_date::text
         FROM public.academic_years ay
         LEFT JOIN public.academic_terms at
           ON at.academic_year_id = ay.id AND at.is_current = true AND at.deleted_at IS NULL
        WHERE ay.school_id = $1 AND ay.is_current = true AND ay.deleted_at IS NULL
        LIMIT 1`,
      [schoolId],
    ),
    pool.query<{ total: string; present: string }>(
      `SELECT count(*) AS total,
              count(*) FILTER (WHERE status IN ('present', 'late')) AS present
         FROM public.attendance_records
        WHERE school_id = $1`,
      [schoolId],
    ),
    pool.query<{
      id: string;
      action: string;
      event_category: string;
      actor_role: string | null;
      created_at: Date;
    }>(
      `SELECT id, action, event_category, actor_role, created_at
         FROM public.audit_logs
        WHERE school_id = $1
        ORDER BY created_at DESC
        LIMIT 7`,
      [schoolId],
    ),
  ]);

  const school = schoolRes.rows[0]!;
  const counts = countsRes.rows[0]!;
  const currentTerm = termRes.rows[0] ?? null;
  const attTotal = Number(attRes.rows[0]?.total ?? 0);
  const attPresent = Number(attRes.rows[0]?.present ?? 0);
  const attRate = attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : null;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-300/70 pb-5">
        <div>
          <p className="font-mono text-xs font-medium text-brand-600 uppercase">
            {school.code} / {school.school_type} / {school.curriculum_framework}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-navy-950">{school.name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {school.district ? `${school.district}, ` : ''}
            {school.region} ({school.default_currency}, {school.timezone})
            {school.motto ? ` - "${school.motto}"` : ''}
          </p>
        </div>

        {currentTerm && (
          <div className="neu-pill flex items-center gap-3 px-4 py-2.5">
            <Calendar className="size-4 text-brand-600" />
            <div className="text-xs leading-tight">
              <p className="font-semibold text-navy-950">
                {currentTerm.year_name}
                {currentTerm.term_name ? ` - ${currentTerm.term_name}` : ''}
              </p>
              {currentTerm.start_date && (
                <p className="font-mono text-[11px] text-slate-600">
                  {currentTerm.start_date} to {currentTerm.end_date}
                </p>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Asymmetric editorial layout: primary operational card (2 cols) + compact academic pulse (1 col) */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="neu-raised flex flex-col justify-between p-6 lg:col-span-2">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-navy-950">School Operations Snapshot</h2>
              <p className="text-xs text-slate-600">Live figures queried directly from your isolated tenant records.</p>
            </div>
            <span className="font-mono text-xs font-semibold text-success">
              {session.activeSchool.roleName}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-slate-300/60 pt-5 sm:grid-cols-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Enrolled Students</p>
              <p className="mt-1 font-mono text-3xl font-bold text-navy-950">{counts.students}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Active Staff</p>
              <p className="mt-1 font-mono text-3xl font-bold text-navy-950">{counts.staff}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Classes</p>
              <p className="mt-1 font-mono text-3xl font-bold text-navy-950">{counts.classes}</p>
              <p className="text-[11px] text-slate-500">{counts.campuses} campus(es)</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
              <p className="mt-1 font-mono text-3xl font-bold text-navy-950">
                {attRate !== null ? `${attRate}%` : 'N/A'}
              </p>
              <p className="text-[11px] text-slate-500">
                {attTotal > 0 ? `${attPresent} of ${attTotal} marks` : 'No sessions logged yet'}
              </p>
            </div>
          </div>
        </div>

        <div className="neu-raised flex flex-col justify-between p-6">
          <div>
            <h2 className="text-base font-bold text-navy-950">Academic Workflow</h2>
            <p className="text-xs text-slate-600">Active term teaching and assessment activity.</p>
          </div>
          <div className="my-5 divide-y divide-slate-300/60 text-sm">
            <div className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-slate-700">
                <Award className="size-4 text-brand-600" /> Examinations
              </span>
              <span className="font-mono font-semibold text-navy-950">{counts.exams}</span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-slate-700">
                <BookOpen className="size-4 text-brand-600" /> Assignments
              </span>
              <span className="font-mono font-semibold text-navy-950">{counts.assignments}</span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-slate-700">
                <ClipboardCheck className="size-4 text-brand-600" /> Attendance Marks
              </span>
              <span className="font-mono font-semibold text-navy-950">{attTotal}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {hasAnyPerm(session, ['attendance.mark', 'attendance.view']) && (
              <Link
                href="/attendance"
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                Take Attendance <ArrowRight className="size-3.5" />
              </Link>
            )}
            {hasAnyPerm(session, ['results.view', 'results.enter']) && (
              <Link href="/examinations" className="neu-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-950">
                Exams &amp; Grades
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="neu-raised p-6 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <ScrollText className="size-4 text-brand-600" /> Recent Audit Trail
            </h2>
            {hasAnyPerm(session, ['audit.view']) && (
              <Link href="/settings/audit-logs" className="flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
                Full log <ArrowRight className="size-3.5" />
              </Link>
            )}
          </div>
          {auditRes.rows.length === 0 ? (
            <p className="text-sm text-slate-600">No audit events recorded for this school yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-300/70 text-slate-500">
                  <tr>
                    <th className="py-2 font-semibold">Action</th>
                    <th className="py-2 font-semibold">Category</th>
                    <th className="py-2 font-semibold">Role</th>
                    <th className="py-2 text-right font-semibold">UTC Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/50">
                  {auditRes.rows.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2.5 font-mono text-navy-950">{ev.action}</td>
                      <td className="py-2.5 text-slate-700">{ev.event_category}</td>
                      <td className="py-2.5 text-slate-600">{ev.actor_role ?? 'system'}</td>
                      <td className="py-2.5 text-right font-mono text-slate-500">
                        {new Date(ev.created_at).toISOString().replace('T', ' ').slice(0, 19)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="neu-raised p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-navy-950">
            <Users className="size-4 text-brand-600" /> Workspace Shortcuts
          </h2>
          <div className="divide-y divide-slate-300/60 text-sm">
            {[
              { href: '/directory', label: 'Students, Guardians & Staff', show: hasAnyPerm(session, ['students.view', 'staff.view']) },
              { href: '/admissions', label: 'Admissions & Enrollment', show: hasAnyPerm(session, ['admissions.view', 'admissions.manage', 'students.manage']) },
              { href: '/academics', label: 'Campuses, Terms & Classes', show: hasAnyPerm(session, ['academics.view', 'campuses.view']) },
              { href: '/assignments', label: 'Homework & Assignments', show: hasAnyPerm(session, ['academics.view', 'results.enter']) },
              { href: '/settings/school', label: 'School Profile & Branding', show: hasAnyPerm(session, ['school.settings.view', 'school.settings.manage']) },
              { href: '/settings/team', label: 'Team Roles & Invitations', show: hasAnyPerm(session, ['users.view', 'users.invite']) },
            ]
              .filter((x) => x.show)
              .map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="flex items-center justify-between py-3 font-medium text-navy-950 transition hover:text-brand-600"
                >
                  <span>{link.label}</span>
                  <ArrowRight className="size-4 text-slate-400" />
                </Link>
              ))}
          </div>
        </div>
      </section>
    </div>
  );
}
