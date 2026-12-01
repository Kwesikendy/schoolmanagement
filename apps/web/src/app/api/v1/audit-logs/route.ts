import { apiError, apiOk, assertNoTenantTampering, requireApiAuth, requireApiPerm } from '@/lib/api-helpers';
import { getPool } from '@/lib/db';

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const permErr = requireApiPerm(auth.session, ['audit.view']);
  if (permErr) return permErr;

  if (!auth.session.activeSchool) {
    return apiError(400, 'ERR_NO_ACTIVE_SCHOOL', 'No active school workspace.');
  }

  const url = new URL(request.url);
  const tamperErr = await assertNoTenantTampering(auth.session, url.searchParams.get('school_id'));
  if (tamperErr) return tamperErr;

  const res = await getPool().query(
    `SELECT id, school_id, actor_id, actor_role, event_category, action, resource_type, resource_id, created_at
       FROM public.audit_logs
      WHERE school_id = $1
      ORDER BY created_at DESC
      LIMIT 50`,
    [auth.session.activeSchool.schoolId],
  );

  return apiOk({ items: res.rows });
}
