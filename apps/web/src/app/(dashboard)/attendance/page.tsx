import { redirect } from 'next/navigation';
import { ClipboardCheck, ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { AttendanceMarker } from './attendance-marker';

export const dynamic = 'force-dynamic';

export default async function AttendancePage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['attendance.view', 'attendance.mark'])) {
    return (
      <div className="neu-raised max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-bold">403 - Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to access attendance records.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const canMark = hasAnyPerm(session, ['attendance.mark']);

  const [classesRes, studentsRes, sessionsRes] = await Promise.all([
    pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
      [schoolId],
    ),
    pool.query<{ id: string; admission_number: string; first_name: string; last_name: string; current_class_id: string | null }>(
      `SELECT id, admission_number, first_name, last_name, current_class_id
         FROM public.students
        WHERE school_id = $1 AND deleted_at IS NULL AND enrollment_status = 'active'
        ORDER BY admission_number ASC`,
      [schoolId],
    ),
    pool.query<{
      id: string;
      session_date: string;
      class_name: string;
      present_count: string;
      absent_count: string;
      late_count: string;
      total_count: string;
    }>(
      `SELECT s.id, s.session_date::text, c.name AS class_name,
              count(r.id) FILTER (WHERE r.status = 'present') AS present_count,
              count(r.id) FILTER (WHERE r.status = 'absent') AS absent_count,
              count(r.id) FILTER (WHERE r.status = 'late') AS late_count,
              count(r.id) AS total_count
         FROM public.attendance_sessions s
         JOIN public.classes c ON c.id = s.class_id
         LEFT JOIN public.attendance_records r ON r.session_id = s.id
        WHERE s.school_id = $1 AND s.deleted_at IS NULL
        GROUP BY s.id, s.session_date, c.name
        ORDER BY s.session_date DESC, s.created_at DESC
        LIMIT 15`,
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-300/70 pb-4">
        <h1 className="text-2xl font-bold text-navy-950">Attendance Register</h1>
        <p className="mt-1 text-sm text-slate-600">
          Record daily class attendance and inspect attendance history for {session.activeSchool.schoolName}.
        </p>
      </header>

      <AttendanceMarker
        classes={classesRes.rows}
        students={studentsRes.rows.map((s) => ({
          id: s.id,
          admission_number: s.admission_number,
          full_name: `${s.first_name} ${s.last_name}`,
          current_class_id: s.current_class_id,
        }))}
        canMark={canMark}
      />

      <section className="neu-raised p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-navy-950">
          <ClipboardCheck className="size-4 text-brand-600" /> Recent Attendance Sessions
        </h2>
        {sessionsRes.rows.length === 0 ? (
          <p className="text-sm text-slate-600">No attendance sessions submitted yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 font-semibold">Date</th>
                  <th className="py-2 font-semibold">Class</th>
                  <th className="py-2 text-right font-semibold">Present</th>
                  <th className="py-2 text-right font-semibold">Late</th>
                  <th className="py-2 text-right font-semibold">Absent</th>
                  <th className="py-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/50">
                {sessionsRes.rows.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 font-mono text-xs text-slate-700">{s.session_date}</td>
                    <td className="py-2.5 font-medium text-navy-950">{s.class_name}</td>
                    <td className="py-2.5 text-right font-mono text-success">{s.present_count}</td>
                    <td className="py-2.5 text-right font-mono text-warning">{s.late_count}</td>
                    <td className="py-2.5 text-right font-mono text-danger">{s.absent_count}</td>
                    <td className="py-2.5 text-right font-mono text-navy-950">{s.total_count}</td>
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
