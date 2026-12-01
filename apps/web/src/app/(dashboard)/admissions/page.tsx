import { redirect } from 'next/navigation';
import { CheckCircle2, ShieldAlert, UserPlus } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { enrollAdmissionAction } from './actions';
import { AdmissionForm } from './admission-form';

export const dynamic = 'force-dynamic';

export default async function AdmissionsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['admissions.view', 'admissions.manage', 'admissions.approve', 'students.manage'])) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to access admissions.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const canManage = hasAnyPerm(session, ['admissions.manage', 'admissions.approve', 'students.manage']);

  const [appsRes, classesRes] = await Promise.all([
    pool.query<{
      id: string;
      application_number: string;
      first_name: string;
      last_name: string;
      guardian_name: string;
      guardian_phone_e164: string;
      boarding_preference: string;
      status: string;
      class_name: string | null;
    }>(
      `SELECT a.id, a.application_number, a.first_name, a.last_name, a.guardian_name,
              a.guardian_phone_e164, a.boarding_preference, a.status, c.name AS class_name
         FROM public.admissions a
         LEFT JOIN public.classes c ON c.id = a.target_class_id
        WHERE a.school_id = $1 AND a.deleted_at IS NULL
        ORDER BY a.created_at DESC`,
      [schoolId],
    ),
    pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">Admissions</h1>
        <p className="text-sm text-slate-500">
          Review student applications and atomically enroll approved applicants into {session.activeSchool.schoolName}.
        </p>
      </div>

      {canManage && <AdmissionForm classes={classesRes.rows} />}

      <section className="soft-card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
          <UserPlus className="size-4 text-brand-600" /> Applications ({appsRes.rows.length})
        </h2>
        {appsRes.rows.length === 0 ? (
          <p className="text-xs text-slate-500">No admission applications submitted yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 font-medium">App #</th>
                  <th className="py-2 font-medium">Applicant</th>
                  <th className="py-2 font-medium">Target Class</th>
                  <th className="py-2 font-medium">Guardian</th>
                  <th className="py-2 font-medium">Status</th>
                  {canManage && <th className="py-2 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody>
                {appsRes.rows.map((a) => (
                  <tr key={a.id} className="border-t border-slate-200/70">
                    <td className="py-2.5 font-mono text-xs text-slate-600">{a.application_number}</td>
                    <td className="py-2.5 font-medium text-navy-900">
                      {a.first_name} {a.last_name}
                    </td>
                    <td className="py-2.5 text-slate-600">{a.class_name ?? 'Unassigned'}</td>
                    <td className="py-2.5 text-xs text-slate-600">
                      {a.guardian_name} ({a.guardian_phone_e164})
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          a.status === 'enrolled'
                            ? 'bg-emerald-100 text-success'
                            : 'bg-brand-100 text-brand-600'
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    {canManage && (
                      <td className="py-2.5 text-right">
                        {a.status !== 'enrolled' ? (
                          <form action={enrollAdmissionAction}>
                            <input type="hidden" name="admission_id" value={a.id} />
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-brand-500"
                            >
                              <CheckCircle2 className="size-3.5" /> Approve &amp; Enroll
                            </button>
                          </form>
                        ) : (
                          <span className="text-xs text-slate-400">Enrolled</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
