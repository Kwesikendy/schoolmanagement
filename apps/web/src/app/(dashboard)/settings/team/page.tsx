import { redirect } from 'next/navigation';
import { Mail, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { revokeInvitationAction } from './actions';
import { InviteForm } from './invite-form';

export const dynamic = 'force-dynamic';

export default async function TeamSettingsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['users.view', 'users.invite', 'users.manage', 'roles.manage'])) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view team memberships.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const canInvite = hasAnyPerm(session, ['users.invite', 'users.manage']);

  const [membersRes, rolesRes, invitesRes] = await Promise.all([
    pool.query<{
      id: string;
      full_name: string;
      email: string;
      role_name: string;
      role_key: string;
      status: string;
      last_login_at: Date | null;
    }>(
      `SELECT sm.id, p.full_name, p.email, r.name AS role_name, r.key AS role_key, sm.status, p.last_login_at
         FROM public.school_memberships sm
         JOIN public.profiles p ON p.id = sm.profile_id
         JOIN public.roles r ON r.id = sm.role_id
        WHERE sm.school_id = $1 AND sm.deleted_at IS NULL AND p.deleted_at IS NULL
        ORDER BY r.key ASC, p.full_name ASC`,
      [schoolId],
    ),
    pool.query<{ key: string; name: string; perm_count: string }>(
      `SELECT r.key, r.name, count(rp.permission_id) AS perm_count
         FROM public.roles r
         LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
        WHERE r.scope = 'school' AND (r.school_id IS NULL OR r.school_id = $1) AND r.deleted_at IS NULL
        GROUP BY r.id, r.key, r.name
        ORDER BY perm_count DESC, r.name ASC`,
      [schoolId],
    ),
    pool.query<{
      id: string;
      email: string;
      role_name: string;
      status: string;
      expires_at: Date;
    }>(
      `SELECT i.id, i.email, r.name AS role_name, i.status, i.expires_at
         FROM public.invitations i
         JOIN public.roles r ON r.id = i.role_id
        WHERE i.school_id = $1 AND i.deleted_at IS NULL
        ORDER BY i.created_at DESC
        LIMIT 25`,
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">Team &amp; Roles</h1>
        <p className="text-sm text-slate-500">
          Active school memberships, staff invitations, and RBAC role matrix for {session.activeSchool.schoolName}.
        </p>
      </div>

      {canInvite && <InviteForm roles={rolesRes.rows.map((r) => ({ key: r.key, name: r.name }))} />}

      <section className="soft-card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
          <Users className="size-4 text-brand-600" /> Active Members ({membersRes.rows.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500 uppercase">
              <tr>
                <th className="py-2 font-medium">Name</th>
                <th className="py-2 font-medium">Email</th>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2 text-right font-medium">Last Login (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {membersRes.rows.map((m) => (
                <tr key={m.id} className="border-t border-slate-200/70">
                  <td className="py-2.5 font-medium text-navy-900">{m.full_name}</td>
                  <td className="py-2.5 text-xs text-slate-600">{m.email}</td>
                  <td className="py-2.5">
                    <span className="rounded bg-brand-100 px-2 py-0.5 text-xs text-brand-600">{m.role_name}</span>
                  </td>
                  <td className="py-2.5">
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-success">{m.status}</span>
                  </td>
                  <td className="py-2.5 text-right text-xs text-slate-500">
                    {m.last_login_at ? new Date(m.last_login_at).toISOString().replace('T', ' ').slice(0, 19) : 'Never'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="soft-card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
          <Mail className="size-4 text-brand-600" /> Invitations ({invitesRes.rows.length})
        </h2>
        {invitesRes.rows.length === 0 ? (
          <p className="text-xs text-slate-500">No invitations sent yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 font-medium">Email</th>
                  <th className="py-2 font-medium">Role</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="py-2 font-medium">Expires (UTC)</th>
                  {canInvite && <th className="py-2 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody>
                {invitesRes.rows.map((inv) => (
                  <tr key={inv.id} className="border-t border-slate-200/70">
                    <td className="py-2.5 text-xs font-medium text-navy-900">{inv.email}</td>
                    <td className="py-2.5 text-xs text-slate-600">{inv.role_name}</td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          inv.status === 'pending'
                            ? 'bg-amber-100 text-warning'
                            : inv.status === 'accepted'
                              ? 'bg-emerald-100 text-success'
                              : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-xs text-slate-500">
                      {new Date(inv.expires_at).toISOString().slice(0, 10)}
                    </td>
                    {canInvite && (
                      <td className="py-2.5 text-right">
                        {inv.status === 'pending' && (
                          <form action={revokeInvitationAction}>
                            <input type="hidden" name="invitation_id" value={inv.id} />
                            <button type="submit" className="soft-btn px-2.5 py-1 text-xs text-danger">
                              Revoke
                            </button>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="soft-card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">
          <ShieldCheck className="size-4 text-brand-600" /> School Roles &amp; Permission Counts
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rolesRes.rows.map((r) => (
            <div key={r.key} className="soft-inset flex items-center justify-between px-3.5 py-2.5">
              <div>
                <p className="text-sm font-medium text-navy-900">{r.name}</p>
                <p className="font-mono text-[11px] text-slate-500">{r.key}</p>
              </div>
              <span className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-brand-600">
                {r.perm_count} perms
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
