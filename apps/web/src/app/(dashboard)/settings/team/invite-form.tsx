'use client';

import { useActionState } from 'react';
import { MailPlus } from 'lucide-react';
import { inviteMemberAction, type InviteState } from './actions';

const empty: InviteState = {};

export function InviteForm({ roles }: { roles: Array<{ key: string; name: string }> }) {
  const [state, action, pending] = useActionState(inviteMemberAction, empty);

  return (
    <form action={action} className="soft-card space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold text-navy-900">
        <MailPlus className="size-4 text-brand-600" /> Invite Staff / Team Member
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <input
          name="email"
          type="email"
          required
          placeholder="staff.member@school.edu.gh"
          className="soft-inset px-3 py-2 text-xs"
        />
        <select name="role_key" defaultValue="teacher" className="soft-inset px-3 py-2 text-xs">
          {roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-60"
        >
          <MailPlus className="size-3.5" /> {pending ? 'Sending invite…' : 'Create Invitation'}
        </button>
      </div>
      {state.error && <p className="text-xs text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs text-success">{state.message}</p>}
    </form>
  );
}
