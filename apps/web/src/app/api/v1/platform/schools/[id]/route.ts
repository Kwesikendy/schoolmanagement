import { z } from 'zod';
import { apiError, apiOk, requireApiAuth, requireApiPerm } from '@/lib/api-helpers';
import { getPool } from '@/lib/db';
import { recordAudit } from '@/lib/dev-session';

const patchSchoolSchema = z.object({
  status: z.enum(['active', 'suspended', 'onboarding']).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const permErr = requireApiPerm(auth.session, ['platform.schools.manage']);
  if (permErr) return permErr;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return apiError(400, 'ERR_VALIDATION', 'Invalid school UUID.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'ERR_VALIDATION', 'Invalid JSON body.');
  }

  const parsed = patchSchoolSchema.safeParse(body);
  if (!parsed.success || !parsed.data.status) {
    return apiError(400, 'ERR_VALIDATION', 'Valid status (active | suspended | onboarding) is required.');
  }

  const res = await getPool().query<{ id: string; name: string; status: string }>(
    `UPDATE public.schools
        SET status = $2
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, name, status`,
    [id, parsed.data.status],
  );

  const updated = res.rows[0];
  if (!updated) {
    return apiError(404, 'ERR_NOT_FOUND', 'School not found.');
  }

  await recordAudit({
    schoolId: updated.id,
    actorId: auth.session.userId,
    actorRole: auth.session.platformRoleKey ?? 'platform_super_admin',
    category: 'admin',
    action: parsed.data.status === 'suspended' ? 'platform.school_suspended' : 'platform.school_reactivated',
    resourceType: 'school',
    resourceId: updated.id,
    afterState: { status: updated.status },
  });

  return apiOk(updated);
}
