'use client';

import { useActionState } from 'react';
import { Plus } from 'lucide-react';
import { createAssignmentAction, type AssignmentState } from './actions';

const empty: AssignmentState = {};

export function AssignmentForm({
  classes,
  subjects,
}: {
  classes: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; code: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(createAssignmentAction, empty);

  return (
    <form action={action} className="neu-raised space-y-4 p-6">
      <h2 className="text-base font-bold text-navy-950">Publish New Assignment</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-navy-900">Title</label>
          <input name="title" required placeholder="e.g. Fractions & Decimals Problem Set 3" className="field-input" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy-900">Class</label>
          <select name="class_id" defaultValue={classes[0]?.id} className="field-input">
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy-900">Subject</label>
          <select name="subject_id" defaultValue={subjects[0]?.id} className="field-input">
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.code} - {s.name}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-navy-900">Instructions</label>
          <input name="instructions" placeholder="Complete exercises 1 to 10 in your workbook." className="field-input" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy-900">Due Date</label>
          <input name="due_date" type="date" required className="field-input" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy-900">Max Score</label>
          <input name="max_score" type="number" defaultValue={20} min={1} max={1000} className="field-input" />
        </div>
      </div>
      {state.error && <p className="text-xs font-medium text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs font-medium text-success">{state.message}</p>}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
      >
        <Plus className="size-3.5" /> {pending ? 'Publishing...' : 'Publish Assignment'}
      </button>
    </form>
  );
}
