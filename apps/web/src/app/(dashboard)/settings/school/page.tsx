import { redirect } from 'next/navigation';
import { Building2, ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { BrandingForm } from './branding-form';

export const dynamic = 'force-dynamic';

export default async function SchoolSettingsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['school.settings.view', 'school.settings.manage'])) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view school settings.</p>
      </div>
    );
  }

  const pool = getPool();
  const res = await pool.query<{
    name: string;
    code: string;
    school_type: string;
    curriculum_framework: string;
    term_system: string;
    region: string;
    district: string | null;
    default_currency: string;
    timezone: string;
    motto: string | null;
    brand_primary_hex: string | null;
    brand_accent_hex: string | null;
    ges_school_code: string | null;
    emis_code: string | null;
    dpc_registration_number: string | null;
  }>(
    `SELECT name, code, school_type, curriculum_framework, term_system, region, district,
            default_currency, timezone, motto, brand_primary_hex, brand_accent_hex,
            ges_school_code, emis_code, dpc_registration_number
       FROM public.schools WHERE id = $1 AND deleted_at IS NULL`,
    [session.activeSchool.schoolId],
  );
  const s = res.rows[0]!;
  const canEdit = hasAnyPerm(session, ['school.settings.manage']);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">School &amp; Branding</h1>
        <p className="text-sm text-slate-500">Institutional identity, Ghana regulatory identifiers, and visual tokens.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="soft-card p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-navy-900">
            <Building2 className="size-4 text-brand-600" /> Institutional Profile
          </h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ['School Name', s.name],
              ['Code', s.code],
              ['Type', s.school_type],
              ['Curriculum', s.curriculum_framework],
              ['Term System', s.term_system],
              ['Location', `${s.district ? `${s.district}, ` : ''}${s.region}`],
              ['Currency / TZ', `${s.default_currency} · ${s.timezone}`],
              ['GES / EMIS', `${s.ges_school_code ?? '—'} / ${s.emis_code ?? '—'}`],
              ['DPC Act 843 Reg', s.dpc_registration_number ?? 'Not registered'],
            ].map(([k, v]) => (
              <div key={k} className="soft-inset p-3">
                <dt className="text-[11px] font-medium text-slate-500 uppercase">{k}</dt>
                <dd className="mt-0.5 font-medium text-navy-900">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="soft-card p-5">
          <h2 className="mb-4 font-semibold text-navy-900">Branding &amp; Motto</h2>
          <BrandingForm
            motto={s.motto ?? ''}
            primaryHex={s.brand_primary_hex ?? '#2554D8'}
            accentHex={s.brand_accent_hex ?? '#12805C'}
            canEdit={canEdit}
          />
        </section>
      </div>
    </div>
  );
}
