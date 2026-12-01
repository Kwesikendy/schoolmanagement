import { Building2, Globe, ShieldAlert, Users, Layers } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { toggleSchoolStatusAction } from './actions';
import { SchoolOnboardingPanel } from './school-onboarding-panel';

export const dynamic = 'force-dynamic';

export default async function PlatformConsolePage() {
  const session = await requireSession();
  if (!hasAnyPerm(session, ['platform.schools.view', 'platform.schools.manage'])) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Platform access required</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          Your current role does not hold <code>platform.schools.view</code>. Sign in with a Master Made platform
          account to access the Platform Console.
        </p>
      </div>
    );
  }

  const pool = getPool();
  const [schoolsRes, plansRes, totalsRes] = await Promise.all([
    pool.query<{
      id: string;
      code: string;
      name: string;
      school_type: string;
      region: string;
      status: string;
      plan_name: string | null;
      sub_status: string | null;
      campuses_count: string;
      students_count: string;
      staff_count: string;
    }>(
      `SELECT s.id, s.code, s.name, s.school_type, s.region, s.status,
              sp.name AS plan_name, ss.status AS sub_status,
              (SELECT count(*) FROM public.campuses c WHERE c.school_id = s.id AND c.deleted_at IS NULL) AS campuses_count,
              (SELECT count(*) FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL) AS students_count,
              (SELECT count(*) FROM public.staff sf WHERE sf.school_id = s.id AND sf.deleted_at IS NULL) AS staff_count
         FROM public.schools s
         LEFT JOIN public.school_subscriptions ss ON ss.school_id = s.id AND ss.deleted_at IS NULL
         LEFT JOIN public.subscription_plans sp ON sp.id = ss.plan_id
        WHERE s.deleted_at IS NULL
        ORDER BY s.name ASC`,
    ),
    pool.query<{
      code: string;
      name: string;
      billing_cycle: string;
      base_price: string;
      currency: string;
      max_students: number | null;
      max_campuses: number | null;
    }>(
      `SELECT code, name, billing_cycle, base_price::text, currency, max_students, max_campuses
         FROM public.subscription_plans
        WHERE deleted_at IS NULL AND is_active = true
        ORDER BY base_price ASC`,
    ),
    pool.query<{ schools: string; users: string; students: string; staff: string }>(
      `SELECT
        (SELECT count(*) FROM public.schools WHERE deleted_at IS NULL) AS schools,
        (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL) AS users,
        (SELECT count(*) FROM public.students WHERE deleted_at IS NULL) AS students,
        (SELECT count(*) FROM public.staff WHERE deleted_at IS NULL) AS staff`,
    ),
  ]);

  const totals = totalsRes.rows[0]!;
  const canManage = hasAnyPerm(session, ['platform.schools.manage']);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-wide text-brand-600 uppercase">
            Master Made Enterprise Ltd · SaaS Control Plane
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-navy-900">Platform Console</h1>
          <p className="text-sm text-slate-500">
            Multi-tenant oversight across registered schools, subscriptions, and aggregate operational metrics.
          </p>
        </div>
      </div>

      {canManage && (
        <SchoolOnboardingPanel plans={plansRes.rows.map((p) => ({ code: p.code, name: p.name }))} />
      )}

      <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Registered Schools', value: Number(totals.schools), icon: Building2 },
          { label: 'Platform Users', value: Number(totals.users), icon: Users },
          { label: 'Total Students', value: Number(totals.students), icon: Globe },
          { label: 'Active Plans', value: plansRes.rows.length, icon: Layers },
        ].map((m) => (
          <div key={m.label} className="soft-card p-5">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase">{m.label}</span>
              <m.icon className="size-4 text-brand-600" />
            </div>
            <p className="mt-2 text-3xl font-semibold text-navy-900">{m.value}</p>
          </div>
        ))}
      </section>

      <section className="soft-card p-5">
        <h2 className="mb-4 font-semibold text-navy-900">Tenant School Directory</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500 uppercase">
              <tr>
                <th className="py-2 font-medium">School</th>
                <th className="py-2 font-medium">Type &amp; Region</th>
                <th className="py-2 font-medium">Subscription</th>
                <th className="py-2 text-right font-medium">Campuses</th>
                <th className="py-2 text-right font-medium">Students</th>
                <th className="py-2 text-right font-medium">Staff</th>
                <th className="py-2 text-right font-medium">Status</th>
                {canManage && <th className="py-2 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody>
              {schoolsRes.rows.map((s) => (
                <tr key={s.id} className="border-t border-slate-200/70">
                  <td className="py-3">
                    <p className="font-medium text-navy-900">{s.name}</p>
                    <p className="font-mono text-xs text-slate-500">{s.code}</p>
                  </td>
                  <td className="py-3 text-xs text-slate-600">
                    {s.school_type} · {s.region}
                  </td>
                  <td className="py-3 text-xs">
                    <span className="font-medium text-navy-900">{s.plan_name ?? 'None'}</span>
                    {s.sub_status && (
                      <span className="ml-1.5 rounded bg-brand-100 px-1.5 py-0.5 text-[10px] text-brand-600 uppercase">
                        {s.sub_status}
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right">{s.campuses_count}</td>
                  <td className="py-3 text-right">{s.students_count}</td>
                  <td className="py-3 text-right">{s.staff_count}</td>
                  <td className="py-3 text-right">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        s.status === 'suspended'
                          ? 'bg-red-100 text-danger'
                          : 'bg-emerald-100 text-success'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  {canManage && (
                    <td className="py-3 text-right">
                      <form action={toggleSchoolStatusAction}>
                        <input type="hidden" name="school_id" value={s.id} />
                        <input
                          type="hidden"
                          name="next_status"
                          value={s.status === 'suspended' ? 'active' : 'suspended'}
                        />
                        <button
                          type="submit"
                          className="soft-btn px-2.5 py-1 text-xs font-medium text-navy-900"
                        >
                          {s.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                        </button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="soft-card p-5">
        <h2 className="mb-4 font-semibold text-navy-900">Subscription Plans</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {plansRes.rows.map((p) => (
            <div key={p.code} className="soft-inset p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-navy-900">{p.name}</h3>
                <span className="font-mono text-xs text-slate-500">{p.code}</span>
              </div>
              <p className="mt-2 text-lg font-semibold text-brand-600">
                {p.currency} {Number(p.base_price).toLocaleString()}
                <span className="text-xs font-normal text-slate-500"> / {p.billing_cycle}</span>
              </p>
              <p className="mt-2 text-xs text-slate-600">
                Limits: {p.max_students ?? 'Unlimited'} students · {p.max_campuses ?? 'Unlimited'} campuses
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
