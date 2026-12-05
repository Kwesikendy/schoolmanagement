'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

const timetableSchema = z
  .object({
    class_id: z.string().uuid(),
    subject_id: z.string().uuid().optional().or(z.literal('')),
    teacher_staff_id: z.string().uuid().optional().or(z.literal('')),
    day_of_week: z.coerce.number().int().min(1).max(5),
    start_time: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
    end_time: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
    room_name: z.string().trim().max(64).optional().or(z.literal('')),
    is_break: z.boolean().default(false),
    break_label: z.string().trim().max(64).optional().or(z.literal('')),
  })
  .refine((d) => d.end_time > d.start_time, { message: 'End time must be after start time.' });

export interface TimetableState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function createTimetableEntryAction(
  _prev: TimetableState,
  formData: FormData,
): Promise<TimetableState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['academics.timetables.manage', 'academics.setup.manage'])) {
    return { error: 'Forbidden: timetable management permission required.' };
  }

  const parsed = timetableSchema.safeParse({
    class_id: String(formData.get('class_id') ?? ''),
    subject_id: String(formData.get('subject_id') ?? ''),
    teacher_staff_id: String(formData.get('teacher_staff_id') ?? ''),
    day_of_week: formData.get('day_of_week'),
    start_time: String(formData.get('start_time') ?? ''),
    end_time: String(formData.get('end_time') ?? ''),
    room_name: String(formData.get('room_name') ?? ''),
    is_break: formData.get('is_break') === 'on',
    break_label: String(formData.get('break_label') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid timetable entry.' };

  const d = parsed.data;
  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  // Conflict detection: class, teacher, or room cannot overlap on the same day
  const conflictRes = await pool.query<{ conflict_type: string }>(
    `SELECT
       CASE
         WHEN class_id = $2 THEN 'class'
         WHEN $3::uuid IS NOT NULL AND teacher_staff_id = $3::uuid THEN 'teacher'
         WHEN $4::varchar IS NOT NULL AND lower(room_name) = lower($4::varchar) THEN 'room'
       END AS conflict_type
       FROM public.timetable_entries
      WHERE school_id = $1
        AND day_of_week = $5
        AND deleted_at IS NULL
        AND start_time < $7::time
        AND end_time > $6::time
        AND (
          class_id = $2
          OR ($3::uuid IS NOT NULL AND teacher_staff_id = $3::uuid)
          OR ($4::varchar IS NOT NULL AND $4::varchar <> '' AND lower(room_name) = lower($4::varchar))
        )
      LIMIT 1`,
    [
      schoolId,
      d.class_id,
      d.teacher_staff_id || null,
      d.room_name || null,
      d.day_of_week,
      d.start_time,
      d.end_time,
    ],
  );

  if (conflictRes.rows[0]) {
    return {
      error: `Schedule conflict detected: ${conflictRes.rows[0].conflict_type} is already booked during ${d.start_time}-${d.end_time}.`,
    };
  }

  const ins = await pool.query<{ id: string }>(
    `INSERT INTO public.timetable_entries
       (school_id, class_id, subject_id, teacher_staff_id, day_of_week, start_time, end_time, room_name, is_break, break_label)
     VALUES ($1, $2, $3, $4, $5, $6::time, $7::time, $8, $9, $10)
     RETURNING id`,
    [
      schoolId,
      d.class_id,
      d.is_break ? null : d.subject_id || null,
      d.is_break ? null : d.teacher_staff_id || null,
      d.day_of_week,
      d.start_time,
      d.end_time,
      d.room_name || null,
      d.is_break,
      d.is_break ? d.break_label || 'Break' : null,
    ],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'timetable.entry_created',
    resourceType: 'timetable_entry',
    resourceId: ins.rows[0]!.id,
    afterState: { day_of_week: d.day_of_week, start_time: d.start_time, end_time: d.end_time },
  });

  revalidatePath('/timetable');
  return { ok: true, message: 'Timetable slot added with zero conflicts.' };
}
