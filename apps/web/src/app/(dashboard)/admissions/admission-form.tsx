'use client';

import { useActionState, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { createAdmissionAction, type AdmissionState } from './actions';

const empty: AdmissionState = {};

export function AdmissionForm({ classes }: { classes: Array<{ id: string; name: string }> }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createAdmissionAction, empty);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-brand-500"
      >
        {open ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
        {open ? 'Close Application Form' : 'New Admission Application'}
      </button>

      {open && (
        <form action={action} className="soft-card mt-4 space-y-3 p-5">
          <h3 className="text-sm font-semibold text-navy-900">Submit Admission Application</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input name="first_name" required placeholder="Applicant first name" className="soft-inset px-3 py-2 text-xs" />
            <input name="last_name" required placeholder="Applicant last name" className="soft-inset px-3 py-2 text-xs" />
            <input name="date_of_birth" type="date" required className="soft-inset px-3 py-2 text-xs" />
            <select name="gender" defaultValue="female" className="soft-inset px-3 py-2 text-xs">
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
            </select>
            <select name="target_class_id" defaultValue="" className="soft-inset px-3 py-2 text-xs">
              <option value="">Target class (optional)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select name="boarding_preference" defaultValue="day" className="soft-inset px-3 py-2 text-xs">
              <option value="day">Day</option>
              <option value="boarding">Boarding</option>
            </select>
            <input name="guardian_name" required placeholder="Guardian full name" className="soft-inset px-3 py-2 text-xs" />
            <input name="guardian_phone_e164" required placeholder="Guardian phone (+233...)" className="soft-inset px-3 py-2 text-xs" />
            <input name="guardian_email" type="email" placeholder="Guardian email (optional)" className="soft-inset px-3 py-2 text-xs" />
            <input name="previous_school" placeholder="Previous school (optional)" className="soft-inset sm:col-span-2 px-3 py-2 text-xs" />
          </div>
          {state.error && <p className="text-xs text-danger">{state.error}</p>}
          {state.ok && <p className="text-xs text-success">{state.message}</p>}
          <button type="submit" disabled={pending} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-500">
            {pending ? 'Submitting…' : 'Submit Application'}
          </button>
        </form>
      )}
    </div>
  );
}
