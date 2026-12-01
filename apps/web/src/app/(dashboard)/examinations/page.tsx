import { redirect } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { ExamWorkspace } from './exam-workspace';

export const dynamic = 'force-dynamic';

export default async function ExaminationsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['results.view', 'results.enter', 'results.approve', 'results.publish'])) {
    return (
      <div className="neu-raised max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-bold">403 - Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to access examinations and results.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [examsRes, scalesRes, bandsRes, studentsRes, subjectsRes, scoresRes] = await Promise.all([
    pool.query<{
      id: string;
      name: string;
      ca_weight: string;
      exam_weight: string;
      status: string;
      scale_name: string;
      score_count: string;
    }>(
      `SELECT e.id, e.name, e.ca_weight::text, e.exam_weight::text, e.status, gs.name AS scale_name,
              (SELECT count(*) FROM public.student_scores ss WHERE ss.examination_id = e.id) AS score_count
         FROM public.examinations e
         JOIN public.grading_scales gs ON gs.id = e.grading_scale_id
        WHERE e.school_id = $1 AND e.deleted_at IS NULL
        ORDER BY e.created_at DESC`,
      [schoolId],
    ),
    pool.query<{ id: string; name: string; pass_mark: string }>(
      `SELECT id, name, pass_mark::text FROM public.grading_scales
        WHERE school_id = $1 AND deleted_at IS NULL ORDER BY is_default DESC, name ASC`,
      [schoolId],
    ),
    pool.query<{
      scale_name: string;
      min_score: string;
      max_score: string;
      grade_letter: string;
      grade_point: string | null;
      description: string;
    }>(
      `SELECT gs.name AS scale_name, gb.min_score::text, gb.max_score::text,
              gb.grade_letter, gb.grade_point::text, gb.description
         FROM public.grade_bands gb
         JOIN public.grading_scales gs ON gs.id = gb.grading_scale_id
        WHERE gb.school_id = $1 AND gs.deleted_at IS NULL
        ORDER BY gs.name ASC, gb.sort_order ASC`,
      [schoolId],
    ),
    pool.query<{ id: string; admission_number: string; first_name: string; last_name: string }>(
      `SELECT id, admission_number, first_name, last_name
         FROM public.students
        WHERE school_id = $1 AND deleted_at IS NULL AND enrollment_status = 'active'
        ORDER BY admission_number ASC`,
      [schoolId],
    ),
    pool.query<{ id: string; code: string; name: string }>(
      `SELECT id, code, name FROM public.subjects
        WHERE school_id = $1 AND deleted_at IS NULL ORDER BY code ASC`,
      [schoolId],
    ),
    pool.query<{
      id: string;
      examination_id: string;
      exam_name: string;
      student_id: string;
      student_name: string;
      subject_name: string;
      ca_score: string;
      exam_score: string;
      total_score: string;
      grade_letter: string | null;
      grade_description: string | null;
    }>(
      `SELECT ss.id, ss.examination_id, e.name AS exam_name, ss.student_id,
              (st.first_name || ' ' || st.last_name) AS student_name,
              sub.name AS subject_name,
              ss.ca_score::text, ss.exam_score::text, ss.total_score::text,
              ss.grade_letter, ss.grade_description
         FROM public.student_scores ss
         JOIN public.examinations e ON e.id = ss.examination_id
         JOIN public.students st ON st.id = ss.student_id
         JOIN public.subjects sub ON sub.id = ss.subject_id
        WHERE ss.school_id = $1
        ORDER BY ss.updated_at DESC
        LIMIT 50`,
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-300/70 pb-4">
        <h1 className="text-2xl font-bold text-navy-950">Examinations &amp; Report Cards</h1>
        <p className="mt-1 text-sm text-slate-600">
          Configurable grading scales, weighted CA/Exam score calculation, approval workflow, and printable report cards.
        </p>
      </header>

      <ExamWorkspace
        exams={examsRes.rows}
        scales={scalesRes.rows}
        bands={bandsRes.rows}
        students={studentsRes.rows.map((s) => ({
          id: s.id,
          label: `${s.admission_number} - ${s.first_name} ${s.last_name}`,
        }))}
        subjects={subjectsRes.rows}
        scores={scoresRes.rows}
        canEnter={hasAnyPerm(session, ['results.enter'])}
        canApprove={hasAnyPerm(session, ['results.approve'])}
        canPublish={hasAnyPerm(session, ['results.publish'])}
      />
    </div>
  );
}
