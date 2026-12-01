'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

export interface ActionFeedback {
  ok?: boolean;
  message?: string;
  error?: string;
}

const studentSchema = z.object({
  admission_number: z.string().trim().min(2).max(40),
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  current_class_id: z.string().uuid().optional().or(z.literal('')),
  boarding_status: z.enum(['day', 'boarding']).default('day'),
});

const staffSchema = z.object({
  staff_number: z.string().trim().min(2).max(40),
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
  designation: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone_e164: z.string().trim().max(20).optional().or(z.literal('')),
  employment_type: z.enum(['full_time', 'part_time', 'contract', 'national_service']).default('full_time'),
});

const guardianLinkSchema = z.object({
  student_id: z.string().uuid(),
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  relationship: z.string().trim().min(2).max(40).default('parent'),
  phone_e164: z.string().trim().min(7).max(20),
  email: z.string().trim().email().optional().or(z.literal('')),
});

export async function createStudentAction(_prev: ActionFeedback, formData: FormData): Promise<ActionFeedback> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['students.manage'])) return { error: 'Forbidden: students.manage required.' };

  const parsed = studentSchema.safeParse({
    admission_number: String(formData.get('admission_number') ?? ''),
    first_name: String(formData.get('first_name') ?? ''),
    last_name: String(formData.get('last_name') ?? ''),
    gender: String(formData.get('gender') ?? 'male'),
    date_of_birth: String(formData.get('date_of_birth') ?? ''),
    current_class_id: String(formData.get('current_class_id') ?? ''),
    boarding_status: String(formData.get('boarding_status') ?? 'day'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid student details.' };

  const d = parsed.data;
  const schoolId = session.activeSchool.schoolId;
  try {
    const ins = await getPool().query<{ id: string }>(
      `INSERT INTO public.students
         (school_id, current_class_id, admission_number, first_name, last_name, gender, date_of_birth, boarding_status, enrollment_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, 'active')
       RETURNING id`,
      [
        schoolId,
        d.current_class_id || null,
        d.admission_number,
        d.first_name,
        d.last_name,
        d.gender,
        d.date_of_birth,
        d.boarding_status,
      ],
    );
    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'admin',
      action: 'student.created',
      resourceType: 'student',
      resourceId: ins.rows[0]!.id,
      afterState: { admission_number: d.admission_number },
    });
    revalidatePath('/directory');
    revalidatePath('/dashboard');
    return { ok: true, message: `Student ${d.first_name} ${d.last_name} (${d.admission_number}) registered.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to register student.';
    return { error: msg.includes('duplicate key') ? 'Admission number already exists in this school.' : msg };
  }
}

export async function createStaffAction(_prev: ActionFeedback, formData: FormData): Promise<ActionFeedback> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['staff.manage'])) return { error: 'Forbidden: staff.manage required.' };

  const parsed = staffSchema.safeParse({
    staff_number: String(formData.get('staff_number') ?? ''),
    first_name: String(formData.get('first_name') ?? ''),
    last_name: String(formData.get('last_name') ?? ''),
    gender: String(formData.get('gender') ?? 'female'),
    designation: String(formData.get('designation') ?? ''),
    email: String(formData.get('email') ?? ''),
    phone_e164: String(formData.get('phone_e164') ?? ''),
    employment_type: String(formData.get('employment_type') ?? 'full_time'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid staff details.' };

  const d = parsed.data;
  const schoolId = session.activeSchool.schoolId;
  try {
    const ins = await getPool().query<{ id: string }>(
      `INSERT INTO public.staff
         (school_id, staff_number, first_name, last_name, gender, designation, email, phone_e164, employment_type, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')
       RETURNING id`,
      [
        schoolId,
        d.staff_number,
        d.first_name,
        d.last_name,
        d.gender,
        d.designation,
        d.email || null,
        d.phone_e164 || null,
        d.employment_type,
      ],
    );
    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'admin',
      action: 'staff.created',
      resourceType: 'staff',
      resourceId: ins.rows[0]!.id,
      afterState: { staff_number: d.staff_number, designation: d.designation },
    });
    revalidatePath('/directory');
    revalidatePath('/dashboard');
    return { ok: true, message: `Staff member ${d.first_name} ${d.last_name} (${d.staff_number}) added.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to add staff.';
    return { error: msg.includes('duplicate key') ? 'Staff number already exists in this school.' : msg };
  }
}

export async function createAndLinkGuardianAction(
  _prev: ActionFeedback,
  formData: FormData,
): Promise<ActionFeedback> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['students.manage'])) return { error: 'Forbidden: students.manage required.' };

  const parsed = guardianLinkSchema.safeParse({
    student_id: String(formData.get('student_id') ?? ''),
    first_name: String(formData.get('first_name') ?? ''),
    last_name: String(formData.get('last_name') ?? ''),
    relationship: String(formData.get('relationship') ?? 'parent'),
    phone_e164: String(formData.get('phone_e164') ?? ''),
    email: String(formData.get('email') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid guardian details.' };

  const d = parsed.data;
  const schoolId = session.activeSchool.schoolId;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // Verify student belongs to this school (tenant check)
    const st = await client.query<{ id: string }>(
      'SELECT id FROM public.students WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL',
      [d.student_id, schoolId],
    );
    if (!st.rows[0]) {
      await client.query('ROLLBACK');
      return { error: 'Forbidden: Student does not belong to the active school.' };
    }

    const gIns = await client.query<{ id: string }>(
      `INSERT INTO public.guardians (school_id, first_name, last_name, relationship_default, phone_e164, email)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [schoolId, d.first_name, d.last_name, d.relationship, d.phone_e164, d.email || null],
    );
    const guardianId = gIns.rows[0]!.id;

    await client.query(
      `INSERT INTO public.student_guardians (school_id, student_id, guardian_id, relationship, is_primary)
       VALUES ($1, $2, $3, $4, true)`,
      [schoolId, d.student_id, guardianId, d.relationship],
    );
    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'admin',
      action: 'guardian.linked',
      resourceType: 'guardian',
      resourceId: guardianId,
      afterState: { student_id: d.student_id, relationship: d.relationship },
    });
    revalidatePath('/directory');
    return { ok: true, message: `Guardian ${d.first_name} ${d.last_name} linked.` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Failed to link guardian.' };
  } finally {
    client.release();
  }
}
