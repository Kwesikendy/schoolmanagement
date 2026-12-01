import { notFound } from 'next/navigation';
import { Database, ShieldCheck, KeyRound, Layers, Building2, CheckCircle2, XCircle } from 'lucide-react';
import { Sidebar } from '@/components/sidebar';
import { getSystemStatus } from '@/lib/db';

export const dynamic = 'force-dynamic';

function Stat({ label, value, icon: Icon }: { label: string; value: number; icon: typeof Database }) {
  return (
    <div className="soft-card p-5">
      <div className="flex items-center justify-between text-slate-500">
        <span className="text-sm">{label}</span>
        <Icon className="size-4" aria-hidden />
      </div>
      <p className="mt-2 text-3xl font-semibold text-navy-900">{value}</p>
    </div>
  );
}

/** Development-only live view of the foundation (database, RLS, RBAC). Not available in production. */
export default async function SystemPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  const s = await getSystemStatus();
  const rlsOk = s.tables.length > 0 && s.tables.every((t) => t.rls && t.policies > 0);

  return (
    <div className="flex min-h-screen">
      <Sidebar activeHref="/dashboard" allowAll />
      <main className="flex-1 p-6 lg:p-10">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-navy-900">Platform foundation status</h1>
            <p className="text-sm text-slate-500">
              Live from the local PostgreSQL database. Development view only; the sidebar previews every
              module from the permission manifest.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${
              s.connected ? 'bg-emerald-100 text-success' : 'bg-red-100 text-danger'
            }`}
          >
            {s.connected ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
            {s.connected ? 'Database connected' : 'Database unavailable'}
          </span>
        </header>

        {s.error && (
          <p className="soft-inset mb-6 p-4 text-sm text-danger" role="alert">
            {s.error}. Start the database with <code>pnpm db:dev</code>.
          </p>
        )}

        <section className="mb-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Registered schools" value={s.counts.schools} icon={Building2} />
          <Stat label="Tables" value={s.tables.length} icon={Database} />
          <Stat label="RLS policies" value={s.counts.policies} icon={ShieldCheck} />
          <Stat label="Permissions" value={s.counts.permissions} icon={KeyRound} />
        </section>

        <div className="grid gap-6 xl:grid-cols-3">
          <section className="soft-card p-5 xl:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold text-navy-900">Tenant tables &amp; row-level security</h2>
              <span className={`text-sm font-medium ${rlsOk ? 'text-success' : 'text-danger'}`}>
                {rlsOk ? 'All tables protected' : 'Attention needed'}
              </span>
            </div>
            <div className="max-h-[28rem] overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-card text-slate-500">
                  <tr>
                    <th className="py-2 font-medium">Table</th>
                    <th className="py-2 font-medium">RLS</th>
                    <th className="py-2 text-right font-medium">Policies</th>
                  </tr>
                </thead>
                <tbody>
                  {s.tables.map((t) => (
                    <tr key={t.name} className="border-t border-slate-200/70">
                      <td className="py-2 font-mono text-xs">{t.name}</td>
                      <td className="py-2">
                        {t.rls ? <span className="text-success">Enabled</span> : <span className="text-danger">Off</span>}
                      </td>
                      <td className="py-2 text-right">{t.policies}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="space-y-6">
            <section className="soft-card p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
                <Layers className="size-4" /> Migrations applied
              </h2>
              <ul className="space-y-1 font-mono text-xs text-slate-600">
                {s.migrations.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </section>
            <section className="soft-card p-5">
              <h2 className="mb-3 font-semibold text-navy-900">System roles ({s.counts.roles})</h2>
              <ul className="flex flex-wrap gap-1.5">
                {s.roles.map((r) => (
                  <li key={`${r.scope}-${r.key}`} className="rounded-md bg-brand-100 px-2 py-0.5 text-xs text-brand-600">
                    {r.key}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
