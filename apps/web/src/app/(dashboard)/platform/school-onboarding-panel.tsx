'use client';

import { useActionState, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { onboardSchoolAction, type OnboardState } from './actions';

const GHANA_REGIONS = [
  'Greater Accra',
  'Ashanti',
  'Central',
  'Eastern',
  'Western',
  'Northern',
  'Volta',
  'Bono',
  'Upper East',
  'Upper West',
];

const initial: OnboardState = {};

export function SchoolOnboardingPanel({ plans }: { plans: Array<{ code: string; name: string }> }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(onboardSchoolAction, initial);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-brand-500"
      >
        {open ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
        {open ? 'Close Onboarding Form' : 'Register New School'}
      </button>

      {open && (
        <form action={action} className="soft-card mt-4 space-y-4 p-5">
          <h3 className="text-sm font-semibold text-navy-900">Guided School Registration &amp; Onboarding</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">School Code</label>
              <input name="code" required placeholder="e.g. TADI-01" className="soft-inset w-full px-3 py-2 text-xs uppercase" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">School Name</label>
              <input name="name" required placeholder="e.g. Takoradi Harbour Academy" className="soft-inset w-full px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">School Type</label>
              <select name="school_type" defaultValue="BASIC" className="soft-inset w-full px-3 py-2 text-xs">
                <option value="PRESCHOOL">Preschool</option>
                <option value="BASIC">Basic (Primary &amp; JHS)</option>
                <option value="SHS">Senior High School</option>
                <option value="TVET">TVET / Technical</option>
                <option value="COMBINED">Combined</option>
                <option value="INTERNATIONAL">International</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Curriculum</label>
              <select name="curriculum_framework" defaultValue="NACCA_GES" className="soft-inset w-full px-3 py-2 text-xs">
                <option value="NACCA_GES">NaCCA / GES</option>
                <option value="WAEC_WASSCE">WAEC / WASSCE</option>
                <option value="CAMBRIDGE">Cambridge</option>
                <option value="IB">IB</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Term System</label>
              <select name="term_system" defaultValue="TRIMESTER" className="soft-inset w-full px-3 py-2 text-xs">
                <option value="TRIMESTER">Trimester (3 terms)</option>
                <option value="SEMESTER">Semester (2 terms)</option>
                <option value="QUARTER">Quarter (4 terms)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Ghana Region</label>
              <select name="region" defaultValue="Greater Accra" className="soft-inset w-full px-3 py-2 text-xs">
                {GHANA_REGIONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">District (Optional)</label>
              <input name="district" placeholder="e.g. Sekondi-Takoradi" className="soft-inset w-full px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Subscription Plan</label>
              <select name="plan_code" defaultValue={plans[0]?.code ?? 'BASIC'} className="soft-inset w-full px-3 py-2 text-xs">
                {plans.map((p) => (
                  <option key={p.code} value={p.code}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Initial Admin Name</label>
              <input name="admin_full_name" required placeholder="e.g. Kojo Mensah" className="soft-inset w-full px-3 py-2 text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Initial Admin Email</label>
              <input name="admin_email" type="email" required placeholder="admin@newschool.edu.gh" className="soft-inset w-full px-3 py-2 text-xs" />
            </div>
          </div>

          {state.error && <p className="text-xs text-danger">{state.error}</p>}
          {state.ok && <p className="text-xs text-success">{state.message}</p>}

          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-60"
          >
            {pending ? 'Onboarding school…' : 'Create School & Initial Admin'}
          </button>
        </form>
      )}
    </div>
  );
}
