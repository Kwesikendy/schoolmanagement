import { redirect } from 'next/navigation';
import { Clock, ShieldAlert } from 'lucide-react';
import { PrintButton } from '@/components/print-button';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { TimetableForm } from './timetable-form';

export const dynamic = 'force-dynamic';
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export default async function TimetablePage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['academics.view', 'academics.timetables.manage', 'academics.setup.manage'])) {
    return (
      <div className="neu-raised max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-bold">403 - Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view timetables.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const canManage = hasAnyPerm(session, ['academics.timetables.manage', 'academics.setup.manage']);

  const [classesRes, subjectsRes, staffRes, entriesRes] = await Promise.all([
    pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
      [schoolId],
    ),
    pool.query<{ id: string; code: string; name: string }>(
      'SELECT id, code, name FROM public.subjects WHERE school_id = $1 AND deleted_at IS NULL ORDER BY code ASC',
      [schoolId],
    ),
    pool.query<{ id: string; first_name: string; last_name: string; designation: string }>(
      'SELECT id, first_name, last_name, designation FROM public.staff WHERE school_id = $1 AND deleted_at IS NULL ORDER BY first_name ASC',
      [schoolId],
    ),
    pool.query<{
      id: string;
      day_of_week: number;
      start_time: string;
      end_time: string;
      room_name: string | null;
      is_break: boolean;
      break_label: string | null;
      class_name: string;
      subject_name: string | null;
      teacher_name: string | null;
    }>(
      `SELECT t.id, t.day_of_week, to_char(t.start_time, 'HH24:MI') AS start_time,
              to_char(t.end_time, 'HH24:MI') AS end_time, t.room_name, t.is_break, t.break_label,
              c.name AS class_name, sub.name AS subject_name,
              (st.first_name || ' ' || st.last_name) AS teacher_name
         FROM public.timetable_entries t
         JOIN public.classes c ON c.id = t.class_id
         LEFT JOIN public.subjects sub ON sub.id = t.subject_id
         LEFT JOIN public.staff st ON st.id = t.teacher_staff_id
        WHERE t.school_id = $1 AND t.deleted_at IS NULL
        ORDER BY t.day_of_week ASC, t.start_time ASC`,
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-300/70 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-950">Timetable Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Weekly class schedules with automatic teacher and room conflict detection for {session.activeSchool.schoolName}.
          </p>
        </div>
        <PrintButton />
      </header>

      {canManage && classesRes.rows.length > 0 && (
        <TimetableForm
          classes={classesRes.rows}
          subjects={subjectsRes.rows}
          teachers={staffRes.rows.map((s) => ({
            id: s.id,
            label: `${s.first_name} ${s.last_name} (${s.designation})`,
          }))}
        />
      )}

      <section className="neu-raised p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-navy-950">
          <Clock className="size-4 text-brand-600" /> Scheduled Lessons ({entriesRes.rows.length})
        </h2>
        {entriesRes.rows.length === 0 ? (
          <p className="text-sm text-slate-600">No timetable lessons scheduled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 font-semibold">Day</th>
                  <th className="py-2 font-semibold">Time</th>
                  <th className="py-2 font-semibold">Class</th>
                  <th className="py-2 font-semibold">Subject</th>
                  <th className="py-2 font-semibold">Teacher</th>
                  <th className="py-2 font-semibold">Room</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/50">
                {entriesRes.rows.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2.5 font-medium text-navy-950">{DAYS[e.day_of_week] ?? e.day_of_week}</td>
                    <td className="py-2.5 font-mono text-xs text-slate-700">{e.start_time} - {e.end_time}</td>
                    <td className="py-2.5 text-navy-950">{e.class_name}</td>
                    <td className="py-2.5 font-medium text-brand-600">
                      {e.is_break ? e.break_label ?? 'Break' : e.subject_name ?? 'General'}
                    </td>
                    <td className="py-2.5 text-slate-700">{e.teacher_name ?? '-'}</td>
                    <td className="py-2.5 font-mono text-xs text-slate-600">{e.room_name ?? '-'}</td>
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
