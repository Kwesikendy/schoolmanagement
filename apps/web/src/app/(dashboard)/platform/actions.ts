'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hashPassword } from '@/lib/dev-password';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';
import { ensureFirebaseAuthUser } from '@/lib/firebase/admin';

const onboardSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(3).max(160),
  school_type: z.enum(['PRESCHOOL', 'BASIC', 'SHS', 'TVET', 'COMBINED', 'INTERNATIONAL']),
  curriculum_framework: z.enum(['NACCA_GES', 'WAEC_WASSCE', 'CAMBRIDGE', 'IB', 'CUSTOM']),
  term_system: z.enum(['TRIMESTER', 'SEMESTER', 'QUARTER']),
  region: z.string().trim().min(2).max(80),
  district: z.string().trim().max(100).optional(),
  plan_code: z.string().trim().min(2).max(40),
  admin_full_name: z.string().trim().min(2).max(120),
  admin_email: z.string().trim().email(),
});

export interface OnboardState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function onboardSchoolAction(_prev: OnboardState, formData: FormData): Promise<OnboardState> {
  const session = await requireSession();
  if (!hasAnyPerm(session, ['platform.schools.manage'])) {
    return { error: 'Forbidden: platform.schools.manage permission required.' };
  }

  const parsed = onboardSchema.safeParse({
    code: String(formData.get('code') ?? ''),
    name: String(formData.get('name') ?? ''),
    school_type: String(formData.get('school_type') ?? 'BASIC'),
    curriculum_framework: String(formData.get('curriculum_framework') ?? 'NACCA_GES'),
    term_system: String(formData.get('term_system') ?? 'TRIMESTER'),
    region: String(formData.get('region') ?? 'Greater Accra'),
    district: String(formData.get('district') ?? ''),
    plan_code: String(formData.get('plan_code') ?? 'STARTER_TERMLY'),
    admin_full_name: String(formData.get('admin_full_name') ?? ''),
    admin_email: String(formData.get('admin_email') ?? ''),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please fill all required fields.' };
  }

  const d = parsed.data;
  const code = d.code.toUpperCase();
  const slug =
    d.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 72) +
    '-' +
    code.toLowerCase();

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const orgId = (await client.query<{ id: string }>('SELECT id FROM public.platform_organizations LIMIT 1')).rows[0]?.id;
    const planId = (await client.query<{ id: string }>('SELECT id FROM public.subscription_plans WHERE code = $1 LIMIT 1', [d.plan_code])).rows[0]?.id;
    if (!orgId || !planId) throw new Error('Platform org or subscription plan not found.');

    const sch = await client.query<{ id: string }>(
      `INSERT INTO public.schools
         (platform_org_id, code, name, slug, school_type, curriculum_framework, term_system, region, district, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')
       RETURNING id`,
      [orgId, code, d.name, slug, d.school_type, d.curriculum_framework, d.term_system, d.region, d.district || null],
    );
    const schoolId = sch.rows[0]!.id;

    await client.query(
      `INSERT INTO public.campuses (school_id, code, name, is_main, region, district, status)
       VALUES ($1, 'MAIN', 'Main Campus', true, $2, $3, 'active')`,
      [schoolId, d.region, d.district || null],
    );

    const yearNow = new Date().getUTCFullYear();
    await client.query(
      `INSERT INTO public.academic_years (school_id, name, start_date, end_date, is_current, status)
       VALUES ($1, $2, $3::date, $4::date, true, 'active')`,
      [schoolId, `${yearNow}/${yearNow + 1}`, `${yearNow}-09-01`, `${yearNow + 1}-07-31`],
    );

    await client.query(
      `INSERT INTO public.school_subscriptions (school_id, plan_id, status, starts_at, ends_at)
       VALUES ($1, $2, 'active', now(), now() + interval '1 year')`,
      [schoolId, planId],
    );

    const email = d.admin_email.toLowerCase();
    const initialPassword = String(formData.get('admin_password') ?? '').trim() || 'School360!Demo';
    const firebaseUid = await ensureFirebaseAuthUser({
      email,
      password: initialPassword,
      displayName: d.admin_full_name,
    });

    const u = await client.query<{ id: string }>(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at)
       VALUES ($1, $2, now())
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
       RETURNING id`,
      [email, hashPassword(initialPassword)],
    );
    const adminId = u.rows[0]!.id;
    await client.query(
      `INSERT INTO public.profiles (id, email, full_name, firebase_uid)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, firebase_uid = COALESCE(public.profiles.firebase_uid, EXCLUDED.firebase_uid)`,
      [adminId, email, d.admin_full_name, firebaseUid],
    );
    await client.query(
      `INSERT INTO public.school_memberships (school_id, profile_id, role_id, status, is_default, activated_at)
       SELECT $1, $2, r.id, 'active', true, now()
         FROM public.roles r WHERE r.key = 'school_admin' AND r.scope = 'school' AND r.school_id IS NULL LIMIT 1`,
      [schoolId, adminId],
    );

    await client.query('COMMIT');
    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.platformRoleKey ?? 'platform_super_admin',
      category: 'admin',
      action: 'platform.school_onboarded',
      resourceType: 'school',
      resourceId: schoolId,
      afterState: { code, name: d.name, admin_email: email },
    });

    revalidatePath('/platform');
    return {
      ok: true,
      message: `${d.name} (${code}) onboarded. Admin ${email} is active in Firebase Auth (initial password: ${initialPassword}).`,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    const msg = err instanceof Error ? err.message : 'Onboarding failed';
    return { error: msg.includes('duplicate key') ? 'A school with that code already exists.' : msg };
  } finally {
    client.release();
  }
}

export async function toggleSchoolStatusAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!hasAnyPerm(session, ['platform.schools.manage'])) return;

  const schoolId = String(formData.get('school_id') ?? '');
  const nextStatus = String(formData.get('next_status') ?? '') === 'suspended' ? 'suspended' : 'active';
  if (!z.string().uuid().safeParse(schoolId).success) return;

  await getPool().query('UPDATE public.schools SET status = $2 WHERE id = $1 AND deleted_at IS NULL', [
    schoolId,
    nextStatus,
  ]);

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.platformRoleKey ?? 'platform_super_admin',
    category: 'admin',
    action: nextStatus === 'suspended' ? 'platform.school_suspended' : 'platform.school_reactivated',
    resourceType: 'school',
    resourceId: schoolId,
    afterState: { status: nextStatus },
  });

  revalidatePath('/platform');
}
