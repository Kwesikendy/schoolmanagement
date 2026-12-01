'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

const assignmentSchema = z.object({
  class_id: z.string().uuid(),
  subject_id: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  instructions: z.string().trim().max(2000).optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  max_score: z.coerce.number().min(1).max(1000).default(100),
});

export interface AssignmentState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function createAssignmentAction(
  _prev: AssignmentState,
  formData: FormData,
): Promise<AssignmentState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['academics.setup.manage', 'results.enter'])) {
    return { error: 'Forbidden: permission required to create assignments.' };
  }

  const parsed = assignmentSchema.safeParse({
    class_id: String(formData.get('class_id') ?? ''),
    subject_id: String(formData.get('subject_id') ?? ''),
    title: String(formData.get('title') ?? ''),
    instructions: String(formData.get('instructions') ?? ''),
    due_date: String(formData.get('due_date') ?? ''),
    max_score: formData.get('max_score') || 100,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid assignment details.' };

  const schoolId = session.activeSchool.schoolId;
  const ins = await getPool().query<{ id: string }>(
    `INSERT INTO public.assignments (school_id, class_id, subject_id, title, instructions, due_at, max_score, created_by, status)
     VALUES ($1, $2, $3, $4, $5, ($6 || 'T23:59:59Z')::timestamptz, $7, $8, 'published')
     RETURNING id`,
    [
      schoolId,
      parsed.data.class_id,
      parsed.data.subject_id,
      parsed.data.title,
      parsed.data.instructions || '',
      parsed.data.due_date,
      parsed.data.max_score,
      session.userId,
    ],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'assignment.created',
    resourceType: 'assignment',
    resourceId: ins.rows[0]!.id,
    afterState: { title: parsed.data.title },
  });

  revalidatePath('/assignments');
  revalidatePath('/dashboard');
  return { ok: true, message: `Assignment "${parsed.data.title}" published.` };
}
