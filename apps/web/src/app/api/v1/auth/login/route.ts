import { loginSchema } from '@school360/validation';
import { apiError, apiOk } from '@/lib/api-helpers';
import { getPool } from '@/lib/db';
import { verifyPassword } from '@/lib/dev-password';
import { createDevSession, recordAudit } from '@/lib/dev-session';

export async function POST(request: Request) {
  if (process.env.NODE_ENV === 'production') {
    return apiError(
      503,
      'ERR_PROVIDER_NOT_CONFIGURED',
      'Local dev auth API is disabled in production; configure Supabase Auth.',
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'ERR_VALIDATION', 'Invalid JSON body.');
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, 'ERR_VALIDATION', 'Invalid email or password format.');
  }

  const email = parsed.data.email.trim().toLowerCase();
  const pool = getPool();
  const userRes = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    encrypted_password: string | null;
    account_status: string;
  }>(
    `SELECT u.id, p.email, p.full_name, u.encrypted_password, p.account_status
       FROM auth.users u
       JOIN public.profiles p ON p.id = u.id
      WHERE lower(u.email) = $1 AND p.deleted_at IS NULL
      LIMIT 1`,
    [email],
  );
  const user = userRes.rows[0];
  if (!user || !verifyPassword(parsed.data.password, user.encrypted_password)) {
    return apiError(401, 'ERR_INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  if (user.account_status !== 'active') {
    return apiError(403, 'ERR_ACCOUNT_SUSPENDED', 'Account is suspended or deactivated.');
  }

  const schoolRes = await pool.query<{ school_id: string; role_key: string }>(
    `SELECT sm.school_id, r.key AS role_key
       FROM public.school_memberships sm
       JOIN public.roles r ON r.id = sm.role_id
      WHERE sm.profile_id = $1 AND sm.status = 'active' AND sm.deleted_at IS NULL
      ORDER BY sm.is_default DESC
      LIMIT 1`,
    [user.id],
  );
  const defaultSchoolId = schoolRes.rows[0]?.school_id ?? null;

  await createDevSession(user.id, defaultSchoolId);
  await recordAudit({
    schoolId: defaultSchoolId,
    actorId: user.id,
    actorRole: schoolRes.rows[0]?.role_key ?? 'platform_user',
    category: 'auth',
    action: 'auth.api_login_succeeded',
    resourceType: 'profile',
    resourceId: user.id,
  });

  return apiOk({
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    activeSchoolId: defaultSchoolId,
  });
}
