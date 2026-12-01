'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

const admissionSchema = z.object({
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  target_class_id: z.string().uuid().optional().or(z.literal('')),
  guardian_name: z.string().trim().min(2).max(160),
  guardian_phone_e164: z.string().trim().min(7).max(20),
  guardian_email: z.string().trim().email().optional().or(z.literal('')),
  previous_school: z.string().trim().max(160).optional().or(z.literal('')),
  boarding_preference: z.enum(['day', 'boarding']).default('day'),
});

export interface AdmissionState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function createAdmissionAction(
  _prev: AdmissionState,
  formData: FormData,
): Promise<AdmissionState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['admissions.manage', 'students.manage'])) {
    return { error: 'Forbidden: admissions.manage permission required.' };
  }

  const parsed = admissionSchema.safeParse({
    first_name: String(formData.get('first_name') ?? ''),
    last_name: String(formData.get('last_name') ?? ''),
    gender: String(formData.get('gender') ?? 'female'),
    date_of_birth: String(formData.get('date_of_birth') ?? ''),
    target_class_id: String(formData.get('target_class_id') ?? ''),
    guardian_name: String(formData.get('guardian_name') ?? ''),
    guardian_phone_e164: String(formData.get('guardian_phone_e164') ?? ''),
    guardian_email: String(formData.get('guardian_email') ?? ''),
    previous_school: String(formData.get('previous_school') ?? ''),
    boarding_preference: String(formData.get('boarding_preference') ?? 'day'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid admission data.' };

  const d = parsed.data;
  const schoolId = session.activeSchool.schoolId;
  const appNum = `APP-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const ins = await getPool().query<{ id: string }>(
    `INSERT INTO public.admissions
       (school_id, target_class_id, application_number, first_name, last_name, gender, date_of_birth,
        guardian_name, guardian_phone_e164, guardian_email, previous_school, boarding_preference, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11, $12, 'submitted')
     RETURNING id`,
    [
      schoolId,
      d.target_class_id || null,
      appNum,
      d.first_name,
      d.last_name,
      d.gender,
      d.date_of_birth,
      d.guardian_name,
      d.guardian_phone_e164,
      d.guardian_email || null,
      d.previous_school || null,
      d.boarding_preference,
    ],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'admission.submitted',
    resourceType: 'admission',
    resourceId: ins.rows[0]!.id,
    afterState: { application_number: appNum },
  });

  revalidatePath('/admissions');
  return { ok: true, message: `Application ${appNum} submitted for ${d.first_name} ${d.last_name}.` };
}

/**
 * Atomically approves an admission, creates the student record + guardian link,
 * and marks the admission as enrolled.
 */
export async function enrollAdmissionAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.activeSchool) return;
  if (!hasAnyPerm(session, ['admissions.approve', 'admissions.manage', 'students.manage'])) return;

  const admissionId = String(formData.get('admission_id') ?? '');
  if (!z.string().uuid().safeParse(admissionId).success) return;

  const schoolId = session.activeSchool.schoolId;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const appRes = await client.query<{
      id: string;
      application_number: string;
      first_name: string;
      last_name: string;
      gender: string;
      date_of_birth: string;
      target_class_id: string | null;
      guardian_name: string;
      guardian_phone_e164: string;
      guardian_email: string | null;
      boarding_preference: string;
      status: string;
    }>(
      `SELECT id, application_number, first_name, last_name, gender, date_of_birth::text,
              target_class_id, guardian_name, guardian_phone_e164, guardian_email,
              boarding_preference, status
         FROM public.admissions
        WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL
        FOR UPDATE`,
      [admissionId, schoolId],
    );
    const app = appRes.rows[0];
    if (!app || app.status === 'enrolled') {
      await client.query('ROLLBACK');
      return;
    }

    const admNum = `${session.activeSchool.schoolCode}-${new Date().getUTCFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const stuRes = await client.query<{ id: string }>(
      `INSERT INTO public.students
         (school_id, current_class_id, admission_number, first_name, last_name, gender,
          date_of_birth, boarding_status, enrollment_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, 'active')
       RETURNING id`,
      [
        schoolId,
        app.target_class_id,
        admNum,
        app.first_name,
        app.last_name,
        app.gender,
        app.date_of_birth,
        app.boarding_preference,
      ],
    );
    const studentId = stuRes.rows[0]!.id;

    const [gFirst, ...gRest] = app.guardian_name.trim().split(/\s+/);
    const gLast = gRest.join(' ') || 'Guardian';
    const gRes = await client.query<{ id: string }>(
      `INSERT INTO public.guardians (school_id, first_name, last_name, phone_e164, email)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [schoolId, gFirst || 'Guardian', gLast, app.guardian_phone_e164, app.guardian_email],
    );
    await client.query(
      `INSERT INTO public.student_guardians (school_id, student_id, guardian_id, relationship, is_primary)
       VALUES ($1, $2, $3, 'parent', true)`,
      [schoolId, studentId, gRes.rows[0]!.id],
    );

    await client.query(
      `UPDATE public.admissions
          SET status = 'enrolled', enrolled_student_id = $3, reviewed_by = $4, reviewed_at = now()
        WHERE id = $1 AND school_id = $2`,
      [admissionId, schoolId, studentId, session.userId],
    );

    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'admin',
      action: 'admission.enrolled_as_student',
      resourceType: 'admission',
      resourceId: admissionId,
      afterState: { student_id: studentId, admission_number: admNum },
    });

    revalidatePath('/admissions');
    revalidatePath('/directory');
    revalidatePath('/dashboard');
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
  } finally {
    client.release();
  }
}
