import { redirect } from 'next/navigation';
import { Bell, Check, Megaphone } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { markNotificationReadAction } from './actions';
import { AnnouncementForm } from './announcement-form';

export const dynamic = 'force-dynamic';

export default async function CommunicationsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const canSend = hasAnyPerm(session, ['communications.send']);

  const [classesRes, announcementsRes, notificationsRes] = await Promise.all([
    pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
      [schoolId],
    ),
    pool.query<{
      id: string;
      title: string;
      body: string;
      audience: string;
      published_at: Date;
      class_name: string | null;
      author_name: string;
    }>(
      `SELECT a.id, a.title, a.body, a.audience, a.published_at, c.name AS class_name, p.full_name AS author_name
         FROM public.announcements a
         JOIN public.profiles p ON p.id = a.created_by
         LEFT JOIN public.classes c ON c.id = a.class_id
        WHERE a.school_id = $1 AND a.deleted_at IS NULL
        ORDER BY a.published_at DESC
        LIMIT 25`,
      [schoolId],
    ),
    pool.query<{
      id: string;
      title: string;
      body: string;
      is_read: boolean;
      created_at: Date;
    }>(
      `SELECT id, title, body, is_read, created_at
         FROM public.in_app_notifications
        WHERE school_id = $1 AND recipient_profile_id = $2
        ORDER BY created_at DESC
        LIMIT 20`,
      [schoolId, session.userId],
    ),
  ]);

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-300/70 pb-4">
        <h1 className="text-2xl font-bold text-navy-950">Communications &amp; Notifications</h1>
        <p className="mt-1 text-sm text-slate-600">
          School announcements and real-time in-app notifications for {session.activeSchool.schoolName}.
        </p>
      </header>

      {canSend && <AnnouncementForm classes={classesRes.rows} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="neu-raised p-6 lg:col-span-2">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-navy-950">
            <Megaphone className="size-4 text-brand-600" /> Announcements ({announcementsRes.rows.length})
          </h2>
          {announcementsRes.rows.length === 0 ? (
            <p className="text-sm text-slate-600">No announcements published yet.</p>
          ) : (
            <div className="divide-y divide-slate-300/60">
              {announcementsRes.rows.map((a) => (
                <article key={a.id} className="py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-navy-950">{a.title}</h3>
                    <span className="font-mono text-[11px] uppercase text-brand-600">
                      {a.audience}{a.class_name ? ` / ${a.class_name}` : ''}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-700">{a.body}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    Posted by {a.author_name} on {new Date(a.published_at).toISOString().slice(0, 10)}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="neu-raised p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-navy-950">
            <Bell className="size-4 text-brand-600" /> Your Inbox ({notificationsRes.rows.filter((n) => !n.is_read).length} unread)
          </h2>
          {notificationsRes.rows.length === 0 ? (
            <p className="text-sm text-slate-600">No notifications in your inbox yet.</p>
          ) : (
            <div className="divide-y divide-slate-300/60">
              {notificationsRes.rows.map((n) => (
                <div key={n.id} className="py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-xs font-semibold ${n.is_read ? 'text-slate-600' : 'text-navy-950'}`}>
                      {n.title}
                    </p>
                    {!n.is_read && (
                      <form action={markNotificationReadAction}>
                        <input type="hidden" name="notification_id" value={n.id} />
                        <button type="submit" className="text-[11px] font-semibold text-brand-600 hover:underline">
                          <Check className="inline size-3" /> Read
                        </button>
                      </form>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
