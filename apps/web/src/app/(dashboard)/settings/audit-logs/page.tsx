import { redirect } from 'next/navigation';
import { ScrollText, ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';

export const dynamic = 'force-dynamic';

export default async function AuditLogsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['audit.view'])) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view school audit logs.</p>
      </div>
    );
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    action: string;
    event_category: string;
    actor_role: string | null;
    resource_type: string | null;
    severity: string;
    created_at: Date;
    actor_email: string | null;
  }>(
    `SELECT a.id, a.action, a.event_category, a.actor_role, a.resource_type, a.severity, a.created_at,
            p.email AS actor_email
       FROM public.audit_logs a
       LEFT JOIN public.profiles p ON p.id = a.actor_id
      WHERE a.school_id = $1
      ORDER BY a.created_at DESC
      LIMIT 50`,
    [session.activeSchool.schoolId],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">Audit Logs</h1>
        <p className="text-sm text-slate-500">
          Append-only, immutable security &amp; operational events for {session.activeSchool.schoolName}.
        </p>
      </div>

      <section className="soft-card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
          <ScrollText className="size-4 text-brand-600" /> Latest Events ({res.rows.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 uppercase">
              <tr>
                <th className="py-2 font-medium">Timestamp (UTC)</th>
                <th className="py-2 font-medium">Action</th>
                <th className="py-2 font-medium">Category</th>
                <th className="py-2 font-medium">Actor</th>
                <th className="py-2 font-medium">Resource</th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map((ev) => (
                <tr key={ev.id} className="border-t border-slate-200/70">
                  <td className="py-2.5 font-mono text-slate-500">
                    {new Date(ev.created_at).toISOString().replace('T', ' ').slice(0, 19)}
                  </td>
                  <td className="py-2.5 font-mono font-medium text-navy-900">{ev.action}</td>
                  <td className="py-2.5">
                    <span className="rounded bg-brand-100 px-2 py-0.5 text-[11px] text-brand-600">
                      {ev.event_category}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-600">
                    {ev.actor_email ?? 'system'} ({ev.actor_role ?? 'n/a'})
                  </td>
                  <td className="py-2.5 text-slate-500">{ev.resource_type ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
