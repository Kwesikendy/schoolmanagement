'use server';

import { createHash, randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

const inviteSchema = z.object({
  email: z.string().trim().email(),
  role_key: z.string().trim().min(2).max(64),
});

export interface InviteState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function inviteMemberAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['users.invite', 'users.manage'])) {
    return { error: 'Forbidden: users.invite permission required.' };
  }

  const parsed = inviteSchema.safeParse({
    email: String(formData.get('email') ?? ''),
    role_key: String(formData.get('role_key') ?? 'teacher'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid invitation.' };

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const roleRes = await pool.query<{ id: string }>(
    `SELECT id FROM public.roles
      WHERE key = $1 AND scope = 'school' AND (school_id IS NULL OR school_id = $2) AND deleted_at IS NULL
      LIMIT 1`,
    [parsed.data.role_key, schoolId],
  );
  const roleId = roleRes.rows[0]?.id;
  if (!roleId) return { error: 'Invalid school role.' };

  const rawToken = randomBytes(24).toString('base64url');
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');

  const ins = await pool.query<{ id: string }>(
    `INSERT INTO public.invitations (school_id, role_id, email, token_hash, invited_by, status, expires_at)
     VALUES ($1, $2, $3, $4, $5, 'pending', now() + interval '7 days')
     RETURNING id`,
    [schoolId, roleId, parsed.data.email.toLowerCase(), tokenHash, session.userId],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'rbac',
    action: 'invitation.created',
    resourceType: 'invitation',
    resourceId: ins.rows[0]!.id,
    afterState: { email: parsed.data.email.toLowerCase(), role_key: parsed.data.role_key },
  });

  revalidatePath('/settings/team');
  return { ok: true, message: `Invitation created for ${parsed.data.email.toLowerCase()} (expires in 7 days).` };
}

export async function revokeInvitationAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.activeSchool) return;
  if (!hasAnyPerm(session, ['users.invite', 'users.manage'])) return;

  const invitationId = String(formData.get('invitation_id') ?? '');
  if (!z.string().uuid().safeParse(invitationId).success) return;

  await getPool().query(
    `UPDATE public.invitations
        SET status = 'revoked', revoked_at = now()
      WHERE id = $1 AND school_id = $2 AND status = 'pending'`,
    [invitationId, session.activeSchool.schoolId],
  );

  await recordAudit({
    schoolId: session.activeSchool.schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'rbac',
    action: 'invitation.revoked',
    resourceType: 'invitation',
    resourceId: invitationId,
  });

  revalidatePath('/settings/team');
}
