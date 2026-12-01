'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { computeWeightedScore, evaluateGrade } from '@school360/shared';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

export interface ExamActionState {
  ok?: boolean;
  message?: string;
  error?: string;
}

const createExamSchema = z
  .object({
    name: z.string().trim().min(3).max(140),
    grading_scale_id: z.string().uuid(),
    ca_weight: z.coerce.number().min(0).max(100),
    exam_weight: z.coerce.number().min(0).max(100),
  })
  .refine((d) => Math.abs(d.ca_weight + d.exam_weight - 100) < 0.01, {
    message: 'CA weight and Exam weight must sum to 100.',
  });

const scoreSchema = z.object({
  examination_id: z.string().uuid(),
  student_id: z.string().uuid(),
  subject_id: z.string().uuid(),
  ca_score: z.coerce.number().min(0).max(100),
  exam_score: z.coerce.number().min(0).max(100),
});

export async function createExaminationAction(
  _prev: ExamActionState,
  formData: FormData,
): Promise<ExamActionState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school workspace.' };
  if (!hasAnyPerm(session, ['results.enter', 'academics.setup.manage'])) {
    return { error: 'Forbidden: permission required to create examinations.' };
  }

  const parsed = createExamSchema.safeParse({
    name: String(formData.get('name') ?? ''),
    grading_scale_id: String(formData.get('grading_scale_id') ?? ''),
    ca_weight: formData.get('ca_weight'),
    exam_weight: formData.get('exam_weight'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid examination data.' };

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const termRes = await pool.query<{ id: string }>(
    'SELECT id FROM public.academic_terms WHERE school_id = $1 AND is_current = true AND deleted_at IS NULL LIMIT 1',
    [schoolId],
  );

  const ins = await pool.query<{ id: string }>(
    `INSERT INTO public.examinations (school_id, academic_term_id, grading_scale_id, name, ca_weight, exam_weight, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'draft')
     RETURNING id`,
    [
      schoolId,
      termRes.rows[0]?.id ?? null,
      parsed.data.grading_scale_id,
      parsed.data.name,
      parsed.data.ca_weight,
      parsed.data.exam_weight,
    ],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'examination.created',
    resourceType: 'examination',
    resourceId: ins.rows[0]!.id,
    afterState: parsed.data,
  });

  revalidatePath('/examinations');
  revalidatePath('/dashboard');
  return { ok: true, message: `Created examination "${parsed.data.name}" in Draft status.` };
}

export async function saveStudentScoreAction(
  _prev: ExamActionState,
  formData: FormData,
): Promise<ExamActionState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school workspace.' };
  if (!hasAnyPerm(session, ['results.enter'])) {
    return { error: 'Forbidden: results.enter permission required.' };
  }

  const parsed = scoreSchema.safeParse({
    examination_id: String(formData.get('examination_id') ?? ''),
    student_id: String(formData.get('student_id') ?? ''),
    subject_id: String(formData.get('subject_id') ?? ''),
    ca_score: formData.get('ca_score'),
    exam_score: formData.get('exam_score'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid score input.' };

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const examRes = await pool.query<{
    id: string;
    grading_scale_id: string;
    ca_weight: string;
    exam_weight: string;
    status: string;
  }>(
    `SELECT id, grading_scale_id, ca_weight::text, exam_weight::text, status
       FROM public.examinations
      WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL`,
    [parsed.data.examination_id, schoolId],
  );
  const exam = examRes.rows[0];
  if (!exam) return { error: 'Examination not found for this school.' };
  if (exam.status === 'published') {
    return { error: 'This examination is already published. Published results cannot be silently modified.' };
  }

  const [scaleRes, bandsRes] = await Promise.all([
    pool.query<{ pass_mark: string }>('SELECT pass_mark::text FROM public.grading_scales WHERE id = $1', [
      exam.grading_scale_id,
    ]),
    pool.query<{
      min_score: string;
      max_score: string;
      grade_letter: string;
      grade_point: string | null;
      description: string;
    }>(
      `SELECT min_score::text, max_score::text, grade_letter, grade_point::text, description
         FROM public.grade_bands
        WHERE grading_scale_id = $1 AND school_id = $2`,
      [exam.grading_scale_id, schoolId],
    ),
  ]);

  const totalScore = computeWeightedScore(
    parsed.data.ca_score,
    parsed.data.exam_score,
    Number(exam.ca_weight),
    Number(exam.exam_weight),
  );
  const grade = evaluateGrade(
    totalScore,
    bandsRes.rows.map((b) => ({
      minScore: Number(b.min_score),
      maxScore: Number(b.max_score),
      gradeLetter: b.grade_letter,
      gradePoint: b.grade_point !== null ? Number(b.grade_point) : null,
      description: b.description,
    })),
    Number(scaleRes.rows[0]?.pass_mark ?? 50),
  );

  try {
    await pool.query(
      `INSERT INTO public.student_scores
         (school_id, examination_id, student_id, subject_id, ca_score, exam_score, total_score, grade_letter, grade_description, entered_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (examination_id, student_id, subject_id)
       DO UPDATE SET ca_score = EXCLUDED.ca_score,
                     exam_score = EXCLUDED.exam_score,
                     total_score = EXCLUDED.total_score,
                     grade_letter = EXCLUDED.grade_letter,
                     grade_description = EXCLUDED.grade_description,
                     entered_by = EXCLUDED.entered_by,
                     updated_at = now()`,
      [
        schoolId,
        parsed.data.examination_id,
        parsed.data.student_id,
        parsed.data.subject_id,
        parsed.data.ca_score,
        parsed.data.exam_score,
        totalScore,
        grade.gradeLetter,
        grade.description,
        session.userId,
      ],
    );
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to save score.' };
  }

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'examination.score_saved',
    resourceType: 'examination',
    resourceId: parsed.data.examination_id,
    afterState: {
      student_id: parsed.data.student_id,
      subject_id: parsed.data.subject_id,
      total_score: totalScore,
      grade: grade.gradeLetter,
    },
  });

  revalidatePath('/examinations');
  return {
    ok: true,
    message: `Score saved: weighted total ${totalScore}% (${grade.gradeLetter} - ${grade.description}).`,
  };
}

export async function transitionExamStatusAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.activeSchool) return;

  const examId = String(formData.get('examination_id') ?? '');
  const nextStatus = String(formData.get('next_status') ?? '');
  if (!z.string().uuid().safeParse(examId).success) return;

  const requiredPerm =
    nextStatus === 'submitted'
      ? (['results.enter'] as const)
      : nextStatus === 'approved'
        ? (['results.approve'] as const)
        : nextStatus === 'published'
          ? (['results.publish'] as const)
          : null;
  if (!requiredPerm || !hasAnyPerm(session, requiredPerm)) return;

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  if (nextStatus === 'approved') {
    await pool.query(
      `UPDATE public.examinations
          SET status = 'approved', approved_by = $3, approved_at = now()
        WHERE id = $1 AND school_id = $2 AND status = 'submitted' AND deleted_at IS NULL`,
      [examId, schoolId, session.userId],
    );
  } else if (nextStatus === 'published') {
    await pool.query(
      `UPDATE public.examinations
          SET status = 'published', published_by = $3, published_at = now()
        WHERE id = $1 AND school_id = $2 AND status = 'approved' AND deleted_at IS NULL`,
      [examId, schoolId, session.userId],
    );
  } else if (nextStatus === 'submitted') {
    await pool.query(
      `UPDATE public.examinations
          SET status = 'submitted'
        WHERE id = $1 AND school_id = $2 AND status = 'draft' AND deleted_at IS NULL`,
      [examId, schoolId],
    );
  }

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: `examination.${nextStatus}`,
    resourceType: 'examination',
    resourceId: examId,
    afterState: { status: nextStatus },
  });

  revalidatePath('/examinations');
}
