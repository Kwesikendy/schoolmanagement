'use server';

import { redirect } from 'next/navigation';
import { loginSchema } from '@school360/validation';
import { getPool } from '@/lib/db';
import { verifyPassword } from '@/lib/dev-password';
import { createDevSession, recordAudit } from '@/lib/dev-session';

export interface LoginState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0] ?? 'form')] ??= issue.message;
    }
    return { fieldErrors };
  }

  if (process.env.NODE_ENV === 'production') {
    return {
      error:
        'Temporary local login is disabled in production. Configure Supabase Auth (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY).',
    };
  }

  const email = parsed.data.email.trim().toLowerCase();
  const pool = getPool();
  const userRes = await pool.query<{
    id: string;
    encrypted_password: string | null;
    account_status: string;
  }>(
    `SELECT u.id, u.encrypted_password, p.account_status
       FROM auth.users u
       JOIN public.profiles p ON p.id = u.id
      WHERE lower(u.email) = $1 AND p.deleted_at IS NULL
      LIMIT 1`,
    [email],
  );

  const user = userRes.rows[0];
  const valid = verifyPassword(parsed.data.password, user?.encrypted_password);
  if (!user || !valid) {
    return { error: 'Invalid email or password.' };
  }
  if (user.account_status !== 'active') {
    return { error: 'This account is suspended or deactivated. Contact your administrator.' };
  }

  const [platRes, schoolRes] = await Promise.all([
    pool.query<{ role_key: string }>(
      `SELECT r.key AS role_key
         FROM public.platform_memberships pm
         JOIN public.roles r ON r.id = pm.role_id
        WHERE pm.profile_id = $1 AND pm.status = 'active' AND pm.deleted_at IS NULL
        LIMIT 1`,
      [user.id],
    ),
    pool.query<{ school_id: string; role_key: string }>(
      `SELECT sm.school_id, r.key AS role_key
         FROM public.school_memberships sm
         JOIN public.roles r ON r.id = sm.role_id
        WHERE sm.profile_id = $1 AND sm.status = 'active' AND sm.deleted_at IS NULL
        ORDER BY sm.is_default DESC
        LIMIT 1`,
      [user.id],
    ),
  ]);

  const defaultSchoolId = schoolRes.rows[0]?.school_id ?? null;
  const actorRole = schoolRes.rows[0]?.role_key ?? platRes.rows[0]?.role_key ?? 'unknown';

  await pool.query('UPDATE public.profiles SET last_login_at = now() WHERE id = $1', [user.id]);
  await createDevSession(user.id, defaultSchoolId);
  await recordAudit({
    schoolId: defaultSchoolId,
    actorId: user.id,
    actorRole,
    category: 'auth',
    action: 'auth.dev_login_succeeded',
    resourceType: 'profile',
    resourceId: user.id,
    afterState: { mode: 'temporary_local_dev_auth' },
  });

  if (!defaultSchoolId && platRes.rows[0]) {
    redirect('/platform');
  }
  redirect('/dashboard');
}
