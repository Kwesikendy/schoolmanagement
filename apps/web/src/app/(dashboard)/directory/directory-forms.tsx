'use client';

import { useActionState, useState } from 'react';
import { Plus, UserCheck, Users, HeartHandshake, X } from 'lucide-react';
import {
  createAndLinkGuardianAction,
  createStaffAction,
  createStudentAction,
  type ActionFeedback,
} from './actions';

const empty: ActionFeedback = {};

export function DirectoryForms({
  classes,
  students,
  canManageStudents,
  canManageStaff,
}: {
  classes: Array<{ id: string; name: string }>;
  students: Array<{ id: string; label: string }>;
  canManageStudents: boolean;
  canManageStaff: boolean;
}) {
  const [panel, setPanel] = useState<'none' | 'student' | 'staff' | 'guardian'>('none');
  const [stState, stAction, stPending] = useActionState(createStudentAction, empty);
  const [sfState, sfAction, sfPending] = useActionState(createStaffAction, empty);
  const [gState, gAction, gPending] = useActionState(createAndLinkGuardianAction, empty);

  if (!canManageStudents && !canManageStaff) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {canManageStudents && (
          <>
            <button
              type="button"
              onClick={() => setPanel(panel === 'student' ? 'none' : 'student')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-brand-500"
            >
              {panel === 'student' ? <X className="size-3.5" /> : <Users className="size-3.5" />}
              Register Student
            </button>
            <button
              type="button"
              onClick={() => setPanel(panel === 'guardian' ? 'none' : 'guardian')}
              className="soft-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-navy-900"
            >
              {panel === 'guardian' ? <X className="size-3.5" /> : <HeartHandshake className="size-3.5" />}
              Link Guardian
            </button>
          </>
        )}
        {canManageStaff && (
          <button
            type="button"
            onClick={() => setPanel(panel === 'staff' ? 'none' : 'staff')}
            className="soft-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-navy-900"
          >
            {panel === 'staff' ? <X className="size-3.5" /> : <UserCheck className="size-3.5" />}
            Add Staff / Teacher
          </button>
        )}
      </div>

      {panel === 'student' && (
        <form action={stAction} className="soft-card space-y-3 p-5">
          <h3 className="text-sm font-semibold text-navy-900">Register New Student</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input name="admission_number" required placeholder="Admission # (e.g. ARA-2026-010)" className="soft-inset px-3 py-2 text-xs" />
            <input name="first_name" required placeholder="First name" className="soft-inset px-3 py-2 text-xs" />
            <input name="last_name" required placeholder="Last name" className="soft-inset px-3 py-2 text-xs" />
            <input name="date_of_birth" type="date" required className="soft-inset px-3 py-2 text-xs" />
            <select name="gender" defaultValue="female" className="soft-inset px-3 py-2 text-xs">
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
            </select>
            <select name="current_class_id" defaultValue="" className="soft-inset px-3 py-2 text-xs">
              <option value="">Assign class (optional)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select name="boarding_status" defaultValue="day" className="soft-inset px-3 py-2 text-xs">
              <option value="day">Day Student</option>
              <option value="boarding">Boarding Student</option>
            </select>
            <button type="submit" disabled={stPending} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-500">
              <Plus className="size-3.5" /> {stPending ? 'Saving…' : 'Save Student'}
            </button>
          </div>
          {stState.error && <p className="text-xs text-danger">{stState.error}</p>}
          {stState.ok && <p className="text-xs text-success">{stState.message}</p>}
        </form>
      )}

      {panel === 'staff' && (
        <form action={sfAction} className="soft-card space-y-3 p-5">
          <h3 className="text-sm font-semibold text-navy-900">Add Staff / Teacher</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input name="staff_number" required placeholder="Staff # (e.g. ARA-STF-010)" className="soft-inset px-3 py-2 text-xs" />
            <input name="first_name" required placeholder="First name" className="soft-inset px-3 py-2 text-xs" />
            <input name="last_name" required placeholder="Last name" className="soft-inset px-3 py-2 text-xs" />
            <input name="designation" required placeholder="Designation (e.g. Maths Teacher)" className="soft-inset px-3 py-2 text-xs" />
            <select name="gender" defaultValue="male" className="soft-inset px-3 py-2 text-xs">
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
            <input name="email" type="email" placeholder="Work email (optional)" className="soft-inset px-3 py-2 text-xs" />
            <input name="phone_e164" placeholder="Phone (+233...)" className="soft-inset px-3 py-2 text-xs" />
            <button type="submit" disabled={sfPending} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-500">
              <Plus className="size-3.5" /> {sfPending ? 'Saving…' : 'Save Staff'}
            </button>
          </div>
          {sfState.error && <p className="text-xs text-danger">{sfState.error}</p>}
          {sfState.ok && <p className="text-xs text-success">{sfState.message}</p>}
        </form>
      )}

      {panel === 'guardian' && (
        <form action={gAction} className="soft-card space-y-3 p-5">
          <h3 className="text-sm font-semibold text-navy-900">Create &amp; Link Guardian to Student</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <select name="student_id" required defaultValue="" className="soft-inset px-3 py-2 text-xs">
              <option value="" disabled>Select student…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
            <input name="first_name" required placeholder="Guardian first name" className="soft-inset px-3 py-2 text-xs" />
            <input name="last_name" required placeholder="Guardian last name" className="soft-inset px-3 py-2 text-xs" />
            <input name="relationship" defaultValue="parent" required placeholder="Relationship (Mother/Father/Guardian)" className="soft-inset px-3 py-2 text-xs" />
            <input name="phone_e164" required placeholder="Phone (+233244...)" className="soft-inset px-3 py-2 text-xs" />
            <input name="email" type="email" placeholder="Email (optional)" className="soft-inset px-3 py-2 text-xs" />
          </div>
          <button type="submit" disabled={gPending} className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-500">
            <Plus className="size-3.5" /> {gPending ? 'Linking…' : 'Link Guardian'}
          </button>
          {gState.error && <p className="text-xs text-danger">{gState.error}</p>}
          {gState.ok && <p className="text-xs text-success">{gState.message}</p>}
        </form>
      )}
    </div>
  );
}
