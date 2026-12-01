'use client';

import { useActionState } from 'react';
import { Save } from 'lucide-react';
import { updateSchoolBrandingAction, type SchoolUpdateState } from './actions';

const initial: SchoolUpdateState = {};

export function BrandingForm({
  motto,
  primaryHex,
  accentHex,
  canEdit,
}: {
  motto: string;
  primaryHex: string;
  accentHex: string;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(updateSchoolBrandingAction, initial);

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="motto" className="mb-1 block text-xs font-medium text-slate-700">
          School Motto
        </label>
        <input
          id="motto"
          name="motto"
          defaultValue={motto}
          disabled={!canEdit}
          className="soft-inset w-full px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="brand_primary_hex" className="mb-1 block text-xs font-medium text-slate-700">
            Primary Brand Color (Hex)
          </label>
          <input
            id="brand_primary_hex"
            name="brand_primary_hex"
            defaultValue={primaryHex}
            disabled={!canEdit}
            className="soft-inset w-full px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60"
          />
        </div>
        <div>
          <label htmlFor="brand_accent_hex" className="mb-1 block text-xs font-medium text-slate-700">
            Accent Brand Color (Hex)
          </label>
          <input
            id="brand_accent_hex"
            name="brand_accent_hex"
            defaultValue={accentHex}
            disabled={!canEdit}
            className="soft-inset w-full px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60"
          />
        </div>
      </div>

      {state.error && <p className="text-xs text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs text-success">School branding saved and recorded in audit log.</p>}

      {canEdit && (
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-60"
        >
          <Save className="size-3.5" /> {pending ? 'Saving…' : 'Save branding'}
        </button>
      )}
    </form>
  );
}
