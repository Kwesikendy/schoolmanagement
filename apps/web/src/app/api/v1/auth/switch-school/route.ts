import { switchSchoolSchema } from '@school360/validation';
import { apiError, apiOk, requireApiAuth } from '@/lib/api-helpers';
import { recordAudit, setActiveSchoolCookie } from '@/lib/dev-session';

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'ERR_VALIDATION', 'Invalid JSON body.');
  }

  const parsed = switchSchoolSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, 'ERR_VALIDATION', 'Valid target_school_id UUID is required.');
  }

  const target = auth.session.memberships.find((m) => m.schoolId === parsed.data.target_school_id);
  if (!target) {
    await recordAudit({
      schoolId: auth.session.activeSchool?.schoolId ?? null,
      actorId: auth.session.userId,
      actorRole: auth.session.activeSchool?.roleKey ?? auth.session.platformRoleKey ?? 'unknown',
      category: 'tenant',
      action: 'security.tenant_tampering_attempt',
      resourceType: 'school',
      afterState: { attempted_school_id: parsed.data.target_school_id },
    });
    return apiError(
      403,
      'ERR_TENANT_ACCESS_DENIED',
      'You do not have an active membership in the requested school.',
    );
  }

  await setActiveSchoolCookie(target.schoolId);
  await recordAudit({
    schoolId: target.schoolId,
    actorId: auth.session.userId,
    actorRole: target.roleKey,
    category: 'tenant',
    action: 'tenant.school_switched',
    resourceType: 'school',
    resourceId: target.schoolId,
  });

  return apiOk({ activeSchool: target });
}
