import { redirect } from 'next/navigation';
import { HeartHandshake, ShieldAlert, UserCheck, Users } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { DirectoryForms } from './directory-forms';

export const dynamic = 'force-dynamic';

export default async function DirectoryPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');

  const canViewStudents = hasAnyPerm(session, ['students.view']);
  const canViewStaff = hasAnyPerm(session, ['staff.view']);
  const canManageStudents = hasAnyPerm(session, ['students.manage']);
  const canManageStaff = hasAnyPerm(session, ['staff.manage']);

  if (!canViewStudents && !canViewStaff) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view student or staff directories.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [studentsRes, staffRes, classesRes, guardiansRes] = await Promise.all([
    canViewStudents
      ? pool.query<{
          id: string;
          admission_number: string;
          first_name: string;
          last_name: string;
          gender: string;
          boarding_status: string;
          enrollment_status: string;
          class_name: string | null;
        }>(
          `SELECT s.id, s.admission_number, s.first_name, s.last_name, s.gender,
                  s.boarding_status, s.enrollment_status, c.name AS class_name
             FROM public.students s
             LEFT JOIN public.classes c ON c.id = s.current_class_id
            WHERE s.school_id = $1 AND s.deleted_at IS NULL
            ORDER BY s.admission_number ASC`,
          [schoolId],
        )
      : Promise.resolve({ rows: [] }),
    canViewStaff
      ? pool.query<{
          id: string;
          staff_number: string;
          first_name: string;
          last_name: string;
          designation: string;
          employment_type: string;
          email: string | null;
          status: string;
        }>(
          `SELECT id, staff_number, first_name, last_name, designation, employment_type, email, status
             FROM public.staff
            WHERE school_id = $1 AND deleted_at IS NULL
            ORDER BY staff_number ASC`,
          [schoolId],
        )
      : Promise.resolve({ rows: [] }),
    pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
      [schoolId],
    ),
    canViewStudents
      ? pool.query<{
          id: string;
          first_name: string;
          last_name: string;
          phone_e164: string;
          relationship: string;
          student_name: string;
        }>(
          `SELECT g.id, g.first_name, g.last_name, g.phone_e164, sg.relationship,
                  (s.first_name || ' ' || s.last_name) AS student_name
             FROM public.guardians g
             JOIN public.student_guardians sg ON sg.guardian_id = g.id AND sg.deleted_at IS NULL
             JOIN public.students s ON s.id = sg.student_id AND s.deleted_at IS NULL
            WHERE g.school_id = $1 AND g.deleted_at IS NULL
            ORDER BY g.created_at DESC`,
          [schoolId],
        )
      : Promise.resolve({ rows: [] }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">School Directory</h1>
        <p className="text-sm text-slate-500">
          Tenant-isolated students, guardians, and staff records for {session.activeSchool.schoolName}.
        </p>
      </div>

      <DirectoryForms
        classes={classesRes.rows}
        students={studentsRes.rows.map((s) => ({
          id: s.id,
          label: `${s.admission_number} — ${s.first_name} ${s.last_name}`,
        }))}
        canManageStudents={canManageStudents}
        canManageStaff={canManageStaff}
      />

      {canViewStudents && (
        <section className="soft-card p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
            <Users className="size-4 text-brand-600" /> Students ({studentsRes.rows.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 font-medium">Admission #</th>
                  <th className="py-2 font-medium">Student Name</th>
                  <th className="py-2 font-medium">Class</th>
                  <th className="py-2 font-medium">Boarding</th>
                  <th className="py-2 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {studentsRes.rows.map((st) => (
                  <tr key={st.id} className="border-t border-slate-200/70">
                    <td className="py-2.5 font-mono text-xs text-slate-600">{st.admission_number}</td>
                    <td className="py-2.5 font-medium text-navy-900">
                      {st.first_name} {st.last_name}
                    </td>
                    <td className="py-2.5 text-slate-600">{st.class_name ?? 'Unassigned'}</td>
                    <td className="py-2.5 text-slate-600 capitalize">{st.boarding_status}</td>
                    <td className="py-2.5 text-right">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-success">
                        {st.enrollment_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {canViewStudents && (
        <section className="soft-card p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
            <HeartHandshake className="size-4 text-brand-600" /> Linked Guardians ({guardiansRes.rows.length})
          </h2>
          {guardiansRes.rows.length === 0 ? (
            <p className="text-xs text-slate-500">No guardians linked yet. Use &ldquo;Link Guardian&rdquo; above to connect a parent/guardian.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 font-medium">Guardian</th>
                    <th className="py-2 font-medium">Relationship</th>
                    <th className="py-2 font-medium">Phone</th>
                    <th className="py-2 font-medium">Linked Student</th>
                  </tr>
                </thead>
                <tbody>
                  {guardiansRes.rows.map((g) => (
                    <tr key={`${g.id}-${g.student_name}`} className="border-t border-slate-200/70">
                      <td className="py-2.5 font-medium text-navy-900">
                        {g.first_name} {g.last_name}
                      </td>
                      <td className="py-2.5 text-slate-600 capitalize">{g.relationship}</td>
                      <td className="py-2.5 font-mono text-xs text-slate-600">{g.phone_e164}</td>
                      <td className="py-2.5 text-slate-700">{g.student_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {canViewStaff && (
        <section className="soft-card p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
            <UserCheck className="size-4 text-brand-600" /> Staff ({staffRes.rows.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 font-medium">Staff #</th>
                  <th className="py-2 font-medium">Name</th>
                  <th className="py-2 font-medium">Designation</th>
                  <th className="py-2 font-medium">Email</th>
                  <th className="py-2 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {staffRes.rows.map((sf) => (
                  <tr key={sf.id} className="border-t border-slate-200/70">
                    <td className="py-2.5 font-mono text-xs text-slate-600">{sf.staff_number}</td>
                    <td className="py-2.5 font-medium text-navy-900">
                      {sf.first_name} {sf.last_name}
                    </td>
                    <td className="py-2.5 text-slate-600">{sf.designation}</td>
                    <td className="py-2.5 text-xs text-slate-500">{sf.email ?? '—'}</td>
                    <td className="py-2.5 text-right">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-success">
                        {sf.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
