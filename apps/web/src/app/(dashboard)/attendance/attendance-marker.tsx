'use client';

import { useActionState, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { saveAttendanceSessionAction, type AttendanceState } from './actions';

type AttStatus = 'present' | 'absent' | 'late' | 'excused';

interface StudentItem {
  id: string;
  admission_number: string;
  full_name: string;
  current_class_id: string | null;
}

const empty: AttendanceState = {};
const STATUSES: readonly AttStatus[] = ['present', 'absent', 'late', 'excused'];

export function AttendanceMarker({
  classes,
  students,
  canMark,
}: {
  classes: Array<{ id: string; name: string }>;
  students: StudentItem[];
  canMark: boolean;
}) {
  const [selectedClass, setSelectedClass] = useState(classes[0]?.id ?? '');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [marks, setMarks] = useState<Record<string, AttStatus>>({});
  const [state, action, pending] = useActionState(saveAttendanceSessionAction, empty);

  const classStudents = useMemo(() => {
    const matched = students.filter((s) => s.current_class_id === selectedClass);
    return matched.length > 0 ? matched : students;
  }, [students, selectedClass]);

  const entriesJson = useMemo(
    () =>
      JSON.stringify(
        classStudents.map((s) => ({
          student_id: s.id,
          status: marks[s.id] ?? 'present',
        })),
      ),
    [classStudents, marks],
  );

  function setStatus(studentId: string, status: AttStatus) {
    setMarks((prev) => ({ ...prev, [studentId]: status }));
  }

  return (
    <form action={action} className="neu-raised space-y-5 p-6">
      <input type="hidden" name="entries_json" value={entriesJson} />

      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-300/60 pb-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="att-class" className="mb-1 block text-xs font-semibold text-navy-900">
              Class
            </label>
            <select
              id="att-class"
              name="class_id"
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="field-input min-w-[200px]"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="att-date" className="mb-1 block text-xs font-semibold text-navy-900">
              Session Date
            </label>
            <input
              id="att-date"
              name="session_date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="field-input"
            />
          </div>
        </div>

        {canMark && classStudents.length > 0 && (
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-xl bg-navy-950 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
          >
            <CheckCircle2 className="size-4" />
            {pending ? 'Saving register...' : 'Submit Daily Register'}
          </button>
        )}
      </div>

      {state.error && <p className="text-xs font-medium text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs font-medium text-success">{state.message}</p>}

      {classStudents.length === 0 ? (
        <p className="text-sm text-slate-600">No students enrolled in this school yet.</p>
      ) : (
        <div className="divide-y divide-slate-300/60">
          {classStudents.map((st) => {
            const current = marks[st.id] ?? 'present';
            return (
              <div key={st.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-semibold text-navy-950">{st.full_name}</p>
                  <p className="font-mono text-xs text-slate-500">{st.admission_number}</p>
                </div>

                <div className="neu-track" role="radiogroup" aria-label={`Attendance for ${st.full_name}`}>
                  {STATUSES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={!canMark}
                      onClick={() => setStatus(st.id, s)}
                      className={`neu-tab capitalize ${current === s ? 'neu-tab-active' : ''}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </form>
  );
}
