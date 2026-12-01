import { z } from 'zod';
import { apiError, apiOk, assertNoTenantTampering, requireApiAuth, requireApiPerm } from '@/lib/api-helpers';
import { getPool } from '@/lib/db';
import { recordAudit } from '@/lib/dev-session';

const createStudentBodySchema = z.object({
  school_id: z.string().uuid().optional(),
  admission_number: z.string().trim().min(2).max(40),
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  boarding_status: z.enum(['day', 'boarding']).default('day'),
});

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const permErr = requireApiPerm(auth.session, ['students.view']);
  if (permErr) return permErr;

  if (!auth.session.activeSchool) {
    return apiError(400, 'ERR_NO_ACTIVE_SCHOOL', 'No active school workspace.');
  }

  const url = new URL(request.url);
  const querySchoolId = url.searchParams.get('school_id');
  const headerSchoolId = request.headers.get('x-active-school-id');
  const tamperErr =
    (await assertNoTenantTampering(auth.session, querySchoolId)) ??
    (await assertNoTenantTampering(auth.session, headerSchoolId));
  if (tamperErr) return tamperErr;

  const res = await getPool().query(
    `SELECT id, school_id, admission_number, first_name, last_name, gender, boarding_status, enrollment_status
       FROM public.students
      WHERE school_id = $1 AND deleted_at IS NULL
      ORDER BY admission_number ASC
      LIMIT 100`,
    [auth.session.activeSchool.schoolId],
  );

  return apiOk({
    schoolId: auth.session.activeSchool.schoolId,
    items: res.rows,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const permErr = requireApiPerm(auth.session, ['students.manage']);
  if (permErr) return permErr;

  if (!auth.session.activeSchool) {
    return apiError(400, 'ERR_NO_ACTIVE_SCHOOL', 'No active school workspace.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'ERR_VALIDATION', 'Invalid JSON body.');
  }

  const parsed = createStudentBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, 'ERR_VALIDATION', 'Student validation failed.', {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }

  const tamperErr = await assertNoTenantTampering(auth.session, parsed.data.school_id);
  if (tamperErr) return tamperErr;

  const schoolId = auth.session.activeSchool.schoolId;
  try {
    const ins = await getPool().query<{ id: string }>(
      `INSERT INTO public.students
         (school_id, admission_number, first_name, last_name, gender, date_of_birth, boarding_status, enrollment_status)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7, 'active')
       RETURNING id`,
      [
        schoolId,
        parsed.data.admission_number,
        parsed.data.first_name,
        parsed.data.last_name,
        parsed.data.gender,
        parsed.data.date_of_birth,
        parsed.data.boarding_status,
      ],
    );
    const studentId = ins.rows[0]!.id;

    await recordAudit({
      schoolId,
      actorId: auth.session.userId,
      actorRole: auth.session.activeSchool.roleKey,
      category: 'admin',
      action: 'student.created',
      resourceType: 'student',
      resourceId: studentId,
      afterState: { admission_number: parsed.data.admission_number },
    });

    return apiOk({ id: studentId, school_id: schoolId }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create student';
    if (msg.includes('duplicate key')) {
      return apiError(409, 'ERR_CONFLICT', 'A student with that admission number already exists.');
    }
    return apiError(500, 'ERR_INTERNAL', 'Could not create student record.');
  }
}
