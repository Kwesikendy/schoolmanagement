import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { PrintButton } from './print-button';

export const dynamic = 'force-dynamic';

export default async function ReportCardPage({
  params,
}: {
  params: Promise<{ examId: string; studentId: string }>;
}) {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['results.view', 'results.enter', 'results.approve', 'results.publish'])) {
    redirect('/dashboard');
  }

  const { examId, studentId } = await params;
  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [schoolRes, examRes, studentRes, scoresRes] = await Promise.all([
    pool.query<{ name: string; code: string; region: string; motto: string | null }>(
      'SELECT name, code, region, motto FROM public.schools WHERE id = $1 AND deleted_at IS NULL',
      [schoolId],
    ),
    pool.query<{ name: string; status: string; ca_weight: string; exam_weight: string }>(
      `SELECT name, status, ca_weight::text, exam_weight::text
         FROM public.examinations WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL`,
      [examId, schoolId],
    ),
    pool.query<{ admission_number: string; first_name: string; last_name: string; class_name: string | null }>(
      `SELECT s.admission_number, s.first_name, s.last_name, c.name AS class_name
         FROM public.students s
         LEFT JOIN public.classes c ON c.id = s.current_class_id
        WHERE s.id = $1 AND s.school_id = $2 AND s.deleted_at IS NULL`,
      [studentId, schoolId],
    ),
    pool.query<{
      subject_code: string;
      subject_name: string;
      ca_score: string;
      exam_score: string;
      total_score: string;
      grade_letter: string | null;
      grade_description: string | null;
    }>(
      `SELECT sub.code AS subject_code, sub.name AS subject_name,
              ss.ca_score::text, ss.exam_score::text, ss.total_score::text,
              ss.grade_letter, ss.grade_description
         FROM public.student_scores ss
         JOIN public.subjects sub ON sub.id = ss.subject_id
        WHERE ss.examination_id = $1 AND ss.student_id = $2 AND ss.school_id = $3
        ORDER BY sub.code ASC`,
      [examId, studentId, schoolId],
    ),
  ]);

  const school = schoolRes.rows[0];
  const exam = examRes.rows[0];
  const student = studentRes.rows[0];
  if (!school || !exam || !student) notFound();

  const scores = scoresRes.rows;
  const avg =
    scores.length > 0
      ? Math.round((scores.reduce((acc, r) => acc + Number(r.total_score), 0) / scores.length) * 100) / 100
      : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="no-print flex items-center justify-between">
        <Link href="/examinations" className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-950 hover:text-brand-600">
          <ArrowLeft className="size-4" /> Back to Examinations
        </Link>
        <PrintButton />
      </div>

      <article className="neu-raised space-y-6 p-8">
        <header className="border-b-2 border-navy-950 pb-4 text-center">
          <h1 className="text-2xl font-bold text-navy-950">{school.name}</h1>
          <p className="text-xs text-slate-600">
            {school.region} {school.motto ? `| "${school.motto}"` : ''}
          </p>
          <p className="mt-2 font-mono text-xs font-semibold tracking-wider text-brand-600 uppercase">
            Student Academic Report Card - {exam.name} ({exam.status})
          </p>
        </header>

        <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Student</p>
            <p className="font-semibold text-navy-950">{student.first_name} {student.last_name}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Admission #</p>
            <p className="font-mono text-navy-950">{student.admission_number}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Class</p>
            <p className="font-medium text-navy-950">{student.class_name ?? 'Unassigned'}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Overall Average</p>
            <p className="font-mono text-lg font-bold text-brand-600">{avg}%</p>
          </div>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="border-y border-slate-400/70 text-xs text-slate-600 uppercase">
            <tr>
              <th className="py-2 font-semibold">Subject</th>
              <th className="py-2 text-right font-semibold">CA ({exam.ca_weight}%)</th>
              <th className="py-2 text-right font-semibold">Exam ({exam.exam_weight}%)</th>
              <th className="py-2 text-right font-semibold">Total</th>
              <th className="py-2 text-center font-semibold">Grade</th>
              <th className="py-2 font-semibold">Remark</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300/60">
            {scores.map((sc) => (
              <tr key={sc.subject_code}>
                <td className="py-2.5 font-medium text-navy-950">{sc.subject_name}</td>
                <td className="py-2.5 text-right font-mono">{sc.ca_score}</td>
                <td className="py-2.5 text-right font-mono">{sc.exam_score}</td>
                <td className="py-2.5 text-right font-mono font-semibold text-navy-950">{sc.total_score}</td>
                <td className="py-2.5 text-center font-mono font-bold text-brand-600">{sc.grade_letter}</td>
                <td className="py-2.5 text-slate-700">{sc.grade_description}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <footer className="flex items-center justify-between border-t border-slate-300/70 pt-4 text-xs text-slate-500">
          <span>Generated by MasterMade School360</span>
          <span>Status: {exam.status.toUpperCase()}</span>
        </footer>
      </article>
    </div>
  );
}
