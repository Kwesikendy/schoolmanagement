import { redirect } from 'next/navigation';
import { Building2, Calendar, GraduationCap, ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';

export const dynamic = 'force-dynamic';

export default async function AcademicsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['academics.view', 'academics.setup.manage', 'campuses.view'])) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view academic structure.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [campuses, years, terms, departments, classes] = await Promise.all([
    pool.query<{ id: string; code: string; name: string; is_main: boolean; region: string | null; status: string }>(
      `SELECT id, code, name, is_main, region, status FROM public.campuses
        WHERE school_id = $1 AND deleted_at IS NULL ORDER BY is_main DESC, name ASC`,
      [schoolId],
    ),
    pool.query<{ id: string; name: string; start_date: string; end_date: string; is_current: boolean; status: string }>(
      `SELECT id, name, start_date::text, end_date::text, is_current, status FROM public.academic_years
        WHERE school_id = $1 AND deleted_at IS NULL ORDER BY start_date DESC`,
      [schoolId],
    ),
    pool.query<{ id: string; name: string; sequence_no: number; start_date: string; end_date: string; is_current: boolean; year_name: string }>(
      `SELECT t.id, t.name, t.sequence_no, t.start_date::text, t.end_date::text, t.is_current, y.name AS year_name
         FROM public.academic_terms t
         JOIN public.academic_years y ON y.id = t.academic_year_id
        WHERE t.school_id = $1 AND t.deleted_at IS NULL
        ORDER BY y.start_date DESC, t.sequence_no ASC`,
      [schoolId],
    ),
    pool.query<{ id: string; code: string; name: string; status: string }>(
      `SELECT id, code, name, status FROM public.departments
        WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC`,
      [schoolId],
    ),
    pool.query<{ id: string; code: string; name: string; grade_level: string | null; stream: string | null; capacity: number | null; dept_name: string | null }>(
      `SELECT c.id, c.code, c.name, c.grade_level, c.stream, c.capacity, d.name AS dept_name
         FROM public.classes c
         LEFT JOIN public.departments d ON d.id = c.department_id
        WHERE c.school_id = $1 AND c.deleted_at IS NULL
        ORDER BY c.name ASC`,
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">Academics &amp; Structure</h1>
        <p className="text-sm text-slate-500">
          Campuses, academic calendar, departments, and classes for {session.activeSchool.schoolName}.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="soft-card p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
            <Building2 className="size-4 text-brand-600" /> Campuses ({campuses.rows.length})
          </h2>
          <ul className="space-y-2">
            {campuses.rows.map((c) => (
              <li key={c.id} className="soft-inset flex items-center justify-between px-3.5 py-2.5 text-sm">
                <div>
                  <p className="font-medium text-navy-900">
                    {c.name}
                    {c.is_main && (
                      <span className="ml-2 rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-medium text-brand-600">
                        Main
                      </span>
                    )}
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    {c.code} · {c.region ?? 'Ghana'}
                  </p>
                </div>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-success">{c.status}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="soft-card p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
            <Calendar className="size-4 text-brand-600" /> Academic Years &amp; Terms
          </h2>
          <div className="space-y-3">
            {years.rows.map((y) => (
              <div key={y.id} className="soft-inset p-3.5">
                <div className="flex items-center justify-between">
                  <p className="font-medium text-navy-900">{y.name}</p>
                  {y.is_current && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-success">
                      Current
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {y.start_date} to {y.end_date}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {terms.rows
                    .filter((t) => t.year_name === y.name)
                    .map((t) => (
                      <span
                        key={t.id}
                        className={`rounded-md px-2 py-0.5 text-xs ${
                          t.is_current ? 'bg-brand-600 text-white' : 'bg-white text-slate-600'
                        }`}
                      >
                        {t.name}
                      </span>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="soft-card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
          <GraduationCap className="size-4 text-brand-600" /> Classes ({classes.rows.length}) · Departments ({departments.rows.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500 uppercase">
              <tr>
                <th className="py-2 font-medium">Code</th>
                <th className="py-2 font-medium">Class Name</th>
                <th className="py-2 font-medium">Department</th>
                <th className="py-2 font-medium">Grade / Stream</th>
                <th className="py-2 text-right font-medium">Capacity</th>
              </tr>
            </thead>
            <tbody>
              {classes.rows.map((cls) => (
                <tr key={cls.id} className="border-t border-slate-200/70">
                  <td className="py-2.5 font-mono text-xs text-slate-600">{cls.code}</td>
                  <td className="py-2.5 font-medium text-navy-900">{cls.name}</td>
                  <td className="py-2.5 text-slate-600">{cls.dept_name ?? '—'}</td>
                  <td className="py-2.5 text-slate-600">
                    {[cls.grade_level, cls.stream].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="py-2.5 text-right text-slate-700">{cls.capacity ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
