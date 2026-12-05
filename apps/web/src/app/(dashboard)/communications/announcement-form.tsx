'use client';

import { useActionState } from 'react';
import { Send } from 'lucide-react';
import { publishAnnouncementAction, type CommState } from './actions';

const empty: CommState = {};

export function AnnouncementForm({ classes }: { classes: Array<{ id: string; name: string }> }) {
  const [state, action, pending] = useActionState(publishAnnouncementAction, empty);

  return (
    <form action={action} className="neu-raised space-y-4 p-6">
      <h2 className="text-base font-bold text-navy-950">Publish School or Class Announcement</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-navy-900">Title</label>
          <input name="title" required placeholder="e.g. Mid-Term Break & Parent-Teacher Conference" className="field-input" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy-900">Audience</label>
          <select name="audience" defaultValue="all" className="field-input">
            <option value="all">Entire School</option>
            <option value="parents">Parents &amp; Guardians</option>
            <option value="staff">Teachers &amp; Staff</option>
            <option value="students">Students</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-navy-900">Message</label>
          <textarea name="body" rows={3} required placeholder="Write clear details..." className="field-input" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy-900">Target Class (Optional)</label>
          <select name="class_id" defaultValue="" className="field-input">
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
      {state.error && <p className="text-xs font-medium text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs font-medium text-success">{state.message}</p>}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
      >
        <Send className="size-3.5" /> {pending ? 'Publishing...' : 'Publish & Notify'}
      </button>
    </form>
  );
}
