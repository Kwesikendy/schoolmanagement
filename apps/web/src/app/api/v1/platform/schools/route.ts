import { z } from 'zod';
import { apiError, apiOk, requireApiAuth, requireApiPerm } from '@/lib/api-helpers';
import { getPool } from '@/lib/db';
import { hashPassword } from '@/lib/dev-password';
import { recordAudit } from '@/lib/dev-session';

const onboardSchoolSchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/i, 'Use letters, numbers, hyphens or underscores'),
  name: z.string().trim().min(3).max(160),
  school_type: z.enum(['PRESCHOOL', 'BASIC', 'SHS', 'TVET', 'COMBINED', 'INTERNATIONAL']).default('BASIC'),
  curriculum_framework: z.enum(['NACCA_GES', 'WAEC_WASSCE', 'CAMBRIDGE', 'IB', 'CUSTOM']).default('NACCA_GES'),
  term_system: z.enum(['TRIMESTER', 'SEMESTER', 'QUARTER']).default('TRIMESTER'),
  region: z.string().trim().min(2).max(80),
  district: z.string().trim().max(100).optional(),
  default_currency: z.enum(['GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN']).default('GHS'),
  plan_code: z.string().trim().min(2).max(40).default('STARTER_TERMLY'),
  admin_full_name: z.string().trim().min(2).max(120),
  admin_email: z.string().trim().email(),
  admin_temp_password: z.string().min(8).max(128).optional(),
});

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const permErr = requireApiPerm(auth.session, ['platform.schools.view', 'platform.schools.manage']);
  if (permErr) return permErr;

  const res = await getPool().query(
    `SELECT id, code, name, school_type, region, status
       FROM public.schools
      WHERE deleted_at IS NULL
      ORDER BY name ASC`,
  );

  return apiOk({ items: res.rows });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const permErr = requireApiPerm(auth.session, ['platform.schools.manage']);
  if (permErr) return permErr;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'ERR_VALIDATION', 'Invalid JSON body.');
  }

  const parsed = onboardSchoolSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, 'ERR_VALIDATION', 'School onboarding validation failed.', {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }

  const d = parsed.data;
  const code = d.code.toUpperCase();
  const slug = d.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72) + '-' + code.toLowerCase();

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const orgRes = await client.query<{ id: string }>(
      'SELECT id FROM public.platform_organizations WHERE deleted_at IS NULL LIMIT 1',
    );
    const platformOrgId = orgRes.rows[0]?.id;
    if (!platformOrgId) {
      throw new Error('Platform organization is not initialized.');
    }

    const planRes = await client.query<{ id: string }>(
      'SELECT id FROM public.subscription_plans WHERE code = $1 AND deleted_at IS NULL LIMIT 1',
      [d.plan_code],
    );
    const planId = planRes.rows[0]?.id;
    if (!planId) {
      await client.query('ROLLBACK');
      return apiError(400, 'ERR_VALIDATION', `Unknown subscription plan code: ${d.plan_code}`);
    }

    const schoolIns = await client.query<{ id: string }>(
      `INSERT INTO public.schools
         (platform_org_id, code, name, slug, school_type, curriculum_framework, term_system,
          region, district, default_currency, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active')
       RETURNING id`,
      [
        platformOrgId,
        code,
        d.name,
        slug,
        d.school_type,
        d.curriculum_framework,
        d.term_system,
        d.region,
        d.district || null,
        d.default_currency,
      ],
    );
    const schoolId = schoolIns.rows[0]!.id;

    // Main campus
    await client.query(
      `INSERT INTO public.campuses (school_id, code, name, is_main, region, district, status)
       VALUES ($1, 'MAIN', 'Main Campus', true, $2, $3, 'active')`,
      [schoolId, d.region, d.district || null],
    );

    // Current academic year
    const yearNow = new Date().getUTCFullYear();
    await client.query(
      `INSERT INTO public.academic_years (school_id, name, start_date, end_date, is_current, status)
       VALUES ($1, $2, $3::date, $4::date, true, 'active')`,
      [schoolId, `${yearNow}/${yearNow + 1}`, `${yearNow}-09-01`, `${yearNow + 1}-07-31`],
    );

    // Subscription
    await client.query(
      `INSERT INTO public.school_subscriptions (school_id, plan_id, status, starts_at, ends_at)
       VALUES ($1, $2, 'active', now(), now() + interval '1 year')`,
      [schoolId, planId],
    );

    // Initial school admin user + membership
    const adminEmail = d.admin_email.toLowerCase();
    const pwHash = hashPassword(d.admin_temp_password || 'School360!Demo');
    const userRes = await client.query<{ id: string }>(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at)
       VALUES ($1, $2, now())
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
       RETURNING id`,
      [adminEmail, pwHash],
    );
    const adminUserId = userRes.rows[0]!.id;

    await client.query(
      `INSERT INTO public.profiles (id, email, full_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name`,
      [adminUserId, adminEmail, d.admin_full_name],
    );

    await client.query(
      `INSERT INTO public.school_memberships (school_id, profile_id, role_id, status, is_default, activated_at)
       SELECT $1, $2, r.id, 'active', true, now()
         FROM public.roles r
        WHERE r.key = 'school_admin' AND r.scope = 'school' AND r.school_id IS NULL
        LIMIT 1`,
      [schoolId, adminUserId],
    );

    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: auth.session.userId,
      actorRole: auth.session.platformRoleKey ?? 'platform_super_admin',
      category: 'admin',
      action: 'platform.school_onboarded',
      resourceType: 'school',
      resourceId: schoolId,
      afterState: { code, name: d.name, plan_code: d.plan_code, admin_email: adminEmail },
    });

    return apiOk({ id: schoolId, code, name: d.name, admin_email: adminEmail }, 201);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    const msg = err instanceof Error ? err.message : 'Failed to onboard school';
    if (msg.includes('duplicate key')) {
      return apiError(409, 'ERR_CONFLICT', 'A school with that code or slug already exists.');
    }
    return apiError(500, 'ERR_INTERNAL', msg);
  } finally {
    client.release();
  }
}
