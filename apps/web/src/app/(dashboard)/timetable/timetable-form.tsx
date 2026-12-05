'use client';

import { useActionState } from 'react';
import { Plus } from 'lucide-react';
import { createTimetableEntryAction, type TimetableState } from './actions';

const empty: TimetableState = {};

export function TimetableForm({
  classes,
  subjects,
  teachers,
}: {
  classes: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; code: string; name: string }>;
  teachers: Array<{ id: string; label: string }>;
}) {
  const [state, action, pending] = useActionState(createTimetableEntryAction, empty);

  return (
    <form action={action} className="no-print neu-raised space-y-4 p-6">
      <h2 className="text-base font-bold text-navy-950">Schedule Class Lesson (Conflict-Checked)</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <select name="class_id" defaultValue={classes[0]?.id} className="field-input">
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select name="day_of_week" defaultValue="1" className="field-input">
          <option value="1">Monday</option>
          <option value="2">Tuesday</option>
          <option value="3">Wednesday</option>
          <option value="4">Thursday</option>
          <option value="5">Friday</option>
        </select>
        <input name="start_time" type="time" required defaultValue="08:00" className="field-input" />
        <input name="end_time" type="time" required defaultValue="09:00" className="field-input" />
        <select name="subject_id" defaultValue={subjects[0]?.id ?? ''} className="field-input">
          <option value="">Subject (or break)</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.code} - {s.name}</option>
          ))}
        </select>
        <select name="teacher_staff_id" defaultValue="" className="field-input">
          <option value="">Assign teacher (optional)</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <input name="room_name" placeholder="Room (e.g. Lab 2 / Block A)" className="field-input" />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
        >
          <Plus className="size-3.5" /> {pending ? 'Checking...' : 'Add Slot'}
        </button>
      </div>
      {state.error && <p className="text-xs font-medium text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs font-medium text-success">{state.message}</p>}
    </form>
  );
}
