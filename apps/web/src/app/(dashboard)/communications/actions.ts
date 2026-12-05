'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

const announcementSchema = z.object({
  title: z.string().trim().min(3).max(180),
  body: z.string().trim().min(5).max(4000),
  audience: z.enum(['all', 'staff', 'parents', 'students']).default('all'),
  class_id: z.string().uuid().optional().or(z.literal('')),
});

export interface CommState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function publishAnnouncementAction(
  _prev: CommState,
  formData: FormData,
): Promise<CommState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['communications.send'])) {
    return { error: 'Forbidden: communications.send permission required.' };
  }

  const parsed = announcementSchema.safeParse({
    title: String(formData.get('title') ?? ''),
    body: String(formData.get('body') ?? ''),
    audience: String(formData.get('audience') ?? 'all'),
    class_id: String(formData.get('class_id') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid announcement.' };

  const schoolId = session.activeSchool.schoolId;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const ins = await client.query<{ id: string }>(
      `INSERT INTO public.announcements (school_id, class_id, title, body, audience, status, published_at, created_by)
       VALUES ($1, $2, $3, $4, $5, 'published', now(), $6)
       RETURNING id`,
      [
        schoolId,
        parsed.data.class_id || null,
        parsed.data.title,
        parsed.data.body,
        parsed.data.audience,
        session.userId,
      ],
    );

    // Fan out real in-app notifications to active school members
    await client.query(
      `INSERT INTO public.in_app_notifications (school_id, recipient_profile_id, title, body, category)
       SELECT $1, sm.profile_id, $2, $3, 'announcement'
         FROM public.school_memberships sm
        WHERE sm.school_id = $1 AND sm.status = 'active' AND sm.deleted_at IS NULL`,
      [schoolId, parsed.data.title, parsed.data.body],
    );

    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'notification',
      action: 'communication.announcement_published',
      resourceType: 'announcement',
      resourceId: ins.rows[0]!.id,
      afterState: { title: parsed.data.title, audience: parsed.data.audience },
    });

    revalidatePath('/communications');
    return { ok: true, message: `Published "${parsed.data.title}" and delivered in-app notifications.` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Failed to publish announcement.' };
  } finally {
    client.release();
  }
}

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.activeSchool) return;
  const notifId = String(formData.get('notification_id') ?? '');
  if (!z.string().uuid().safeParse(notifId).success) return;

  await getPool().query(
    `UPDATE public.in_app_notifications
        SET is_read = true, read_at = now()
      WHERE id = $1 AND school_id = $2 AND recipient_profile_id = $3`,
    [notifId, session.activeSchool.schoolId, session.userId],
  );
  revalidatePath('/communications');
}
