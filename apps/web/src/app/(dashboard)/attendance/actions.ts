'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

const entrySchema = z.object({
  student_id: z.string().uuid(),
  status: z.enum(['present', 'absent', 'late', 'excused']),
});

const payloadSchema = z.object({
  class_id: z.string().uuid(),
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  entries: z.array(entrySchema).min(1, 'At least one student is required'),
});

export interface AttendanceState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function saveAttendanceSessionAction(
  _prev: AttendanceState,
  formData: FormData,
): Promise<AttendanceState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school workspace.' };
  if (!hasAnyPerm(session, ['attendance.mark'])) {
    return { error: 'Forbidden: attendance.mark permission is required.' };
  }

  let parsedEntries: unknown = [];
  try {
    parsedEntries = JSON.parse(String(formData.get('entries_json') ?? '[]'));
  } catch {
    return { error: 'Invalid attendance payload.' };
  }

  const parsed = payloadSchema.safeParse({
    class_id: String(formData.get('class_id') ?? ''),
    session_date: String(formData.get('session_date') ?? ''),
    entries: parsedEntries,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid attendance data.' };
  }

  const schoolId = session.activeSchool.schoolId;
  const { class_id, session_date, entries } = parsed.data;
  const client = await getPool().connect();

  try {
    await client.query('BEGIN');

    // Verify class belongs to active school
    const cls = await client.query<{ id: string }>(
      'SELECT id FROM public.classes WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL',
      [class_id, schoolId],
    );
    if (!cls.rows[0]) {
      await client.query('ROLLBACK');
      return { error: 'Forbidden: Class does not belong to the active school.' };
    }

    const termRes = await client.query<{ id: string }>(
      'SELECT id FROM public.academic_terms WHERE school_id = $1 AND is_current = true AND deleted_at IS NULL LIMIT 1',
      [schoolId],
    );
    const termId = termRes.rows[0]?.id ?? null;

    const sessRes = await client.query<{ id: string }>(
      `INSERT INTO public.attendance_sessions (school_id, class_id, academic_term_id, session_date, marked_by, status)
       VALUES ($1, $2, $3, $4::date, $5, 'submitted')
       ON CONFLICT (school_id, class_id, session_date) WHERE deleted_at IS NULL
       DO UPDATE SET marked_by = EXCLUDED.marked_by, status = 'submitted', updated_at = now()
       RETURNING id`,
      [schoolId, class_id, termId, session_date, session.userId],
    );
    const sessionId = sessRes.rows[0]!.id;

    for (const entry of entries) {
      await client.query(
        `INSERT INTO public.attendance_records (school_id, session_id, student_id, status)
         SELECT $1, $2, s.id, $4
           FROM public.students s
          WHERE s.id = $3 AND s.school_id = $1 AND s.deleted_at IS NULL
         ON CONFLICT (session_id, student_id)
         DO UPDATE SET status = EXCLUDED.status, updated_at = now()`,
        [schoolId, sessionId, entry.student_id, entry.status],
      );
    }

    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'admin',
      action: 'attendance.session_saved',
      resourceType: 'attendance_session',
      resourceId: sessionId,
      afterState: { class_id, session_date, student_count: entries.length },
    });

    revalidatePath('/attendance');
    revalidatePath('/dashboard');
    return { ok: true, message: `Saved attendance for ${entries.length} student(s) on ${session_date}.` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Failed to save attendance.' };
  } finally {
    client.release();
  }
}
