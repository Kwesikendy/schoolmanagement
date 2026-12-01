'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, FileText, Lock, Plus, Send } from 'lucide-react';
import {
  createExaminationAction,
  saveStudentScoreAction,
  transitionExamStatusAction,
  type ExamActionState,
} from './actions';

const empty: ExamActionState = {};

interface ExamRow {
  id: string;
  name: string;
  ca_weight: string;
  exam_weight: string;
  status: string;
  scale_name: string;
  score_count: string;
}

interface ScoreRow {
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
}

export function ExamWorkspace({
  exams,
  scales,
  bands,
  students,
  subjects,
  scores,
  canEnter,
  canApprove,
  canPublish,
}: {
  exams: ExamRow[];
  scales: Array<{ id: string; name: string; pass_mark: string }>;
  bands: Array<{
    scale_name: string;
    min_score: string;
    max_score: string;
    grade_letter: string;
    grade_point: string | null;
    description: string;
  }>;
  students: Array<{ id: string; label: string }>;
  subjects: Array<{ id: string; name: string; code: string }>;
  scores: ScoreRow[];
  canEnter: boolean;
  canApprove: boolean;
  canPublish: boolean;
}) {
  const [tab, setTab] = useState<'exams' | 'scores' | 'grading'>('exams');
  const [createState, createAction, createPending] = useActionState(createExaminationAction, empty);
  const [scoreState, scoreAction, scorePending] = useActionState(saveStudentScoreAction, empty);

  return (
    <div className="space-y-6">
      <div className="neu-track" role="tablist" aria-label="Examinations sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'exams'}
          onClick={() => setTab('exams')}
          className={`neu-tab ${tab === 'exams' ? 'neu-tab-active' : ''}`}
        >
          Examinations &amp; Approval
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'scores'}
          onClick={() => setTab('scores')}
          className={`neu-tab ${tab === 'scores' ? 'neu-tab-active' : ''}`}
        >
          Score Entry &amp; Report Cards
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'grading'}
          onClick={() => setTab('grading')}
          className={`neu-tab ${tab === 'grading' ? 'neu-tab-active' : ''}`}
        >
          Configurable Grading Scale
        </button>
      </div>

      {tab === 'exams' && (
        <div className="space-y-6">
          {canEnter && scales.length > 0 && (
            <form action={createAction} className="neu-raised space-y-4 p-6">
              <h2 className="text-base font-bold text-navy-950">Create Examination Cycle</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-navy-900">Examination Name</label>
                  <input name="name" required placeholder="e.g. Term 1 End-of-Term Exams" className="field-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">Grading Scale</label>
                  <select name="grading_scale_id" defaultValue={scales[0]?.id} className="field-input">
                    {scales.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">CA Weight (%)</label>
                  <input name="ca_weight" type="number" defaultValue={30} min={0} max={100} className="field-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">Exam Weight (%)</label>
                  <input name="exam_weight" type="number" defaultValue={70} min={0} max={100} className="field-input" />
                </div>
              </div>
              {createState.error && <p className="text-xs font-medium text-danger">{createState.error}</p>}
              {createState.ok && <p className="text-xs font-medium text-success">{createState.message}</p>}
              <button
                type="submit"
                disabled={createPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                <Plus className="size-3.5" /> {createPending ? 'Creating...' : 'Create Examination'}
              </button>
            </form>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-navy-950">
              <Award className="size-4 text-brand-600" /> Active Examinations ({exams.length})
            </h2>
            {exams.length === 0 ? (
              <p className="text-sm text-slate-600">No examinations created yet. Create one above to start entering scores.</p>
            ) : (
              <div className="divide-y divide-slate-300/60">
                {exams.map((ex) => (
                  <div key={ex.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                    <div>
                      <p className="font-semibold text-navy-950">{ex.name}</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Weights: CA {ex.ca_weight}% / Exam {ex.exam_weight}% | Scale: {ex.scale_name} | {ex.score_count} score(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-semibold uppercase text-brand-600">
                        {ex.status}
                      </span>
                      {ex.status === 'draft' && canEnter && (
                        <form action={transitionExamStatusAction}>
                          <input type="hidden" name="examination_id" value={ex.id} />
                          <input type="hidden" name="next_status" value="submitted" />
                          <button type="submit" className="neu-pill inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-950">
                            <Send className="size-3.5" /> Submit for Approval
                          </button>
                        </form>
                      )}
                      {ex.status === 'submitted' && canApprove && (
                        <form action={transitionExamStatusAction}>
                          <input type="hidden" name="examination_id" value={ex.id} />
                          <input type="hidden" name="next_status" value="approved" />
                          <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-500">
                            <CheckCircle2 className="size-3.5" /> Approve Results
                          </button>
                        </form>
                      )}
                      {ex.status === 'approved' && canPublish && (
                        <form action={transitionExamStatusAction}>
                          <input type="hidden" name="examination_id" value={ex.id} />
                          <input type="hidden" name="next_status" value="published" />
                          <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800">
                            <Lock className="size-3.5" /> Publish &amp; Lock
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'scores' && (
        <div className="space-y-6">
          {canEnter && exams.length > 0 && (
            <form action={scoreAction} className="neu-raised space-y-4 p-6">
              <h2 className="text-base font-bold text-navy-950">Enter Student Score</h2>
              <p className="text-xs text-slate-600">
                Weighted total and grade letter are calculated server-side from the examination grading scale. Published exams are locked by database trigger.
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">Examination</label>
                  <select name="examination_id" defaultValue={exams[0]?.id} className="field-input">
                    {exams.map((e) => (
                      <option key={e.id} value={e.id}>{e.name} ({e.status})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">Student</label>
                  <select name="student_id" defaultValue={students[0]?.id} className="field-input">
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">Subject</label>
                  <select name="subject_id" defaultValue={subjects[0]?.id} className="field-input">
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>{sub.code} - {sub.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">CA Score (0-100)</label>
                  <input name="ca_score" type="number" step="0.5" min={0} max={100} required defaultValue={75} className="field-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-navy-900">Exam Score (0-100)</label>
                  <input name="exam_score" type="number" step="0.5" min={0} max={100} required defaultValue={82} className="field-input" />
                </div>
              </div>
              {scoreState.error && <p className="text-xs font-medium text-danger">{scoreState.error}</p>}
              {scoreState.ok && <p className="text-xs font-medium text-success">{scoreState.message}</p>}
              <button
                type="submit"
                disabled={scorePending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                {scorePending ? 'Calculating & saving...' : 'Save Score'}
              </button>
            </form>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-4 text-base font-bold text-navy-950">Recorded Scores &amp; Report Cards ({scores.length})</h2>
            {scores.length === 0 ? (
              <p className="text-sm text-slate-600">No scores recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 font-semibold">Student</th>
                      <th className="py-2 font-semibold">Examination</th>
                      <th className="py-2 font-semibold">Subject</th>
                      <th className="py-2 text-right font-semibold">CA</th>
                      <th className="py-2 text-right font-semibold">Exam</th>
                      <th className="py-2 text-right font-semibold">Total</th>
                      <th className="py-2 text-center font-semibold">Grade</th>
                      <th className="py-2 text-right font-semibold">Report Card</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/50">
                    {scores.map((sc) => (
                      <tr key={sc.id}>
                        <td className="py-2.5 font-medium text-navy-950">{sc.student_name}</td>
                        <td className="py-2.5 text-xs text-slate-600">{sc.exam_name}</td>
                        <td className="py-2.5 text-slate-700">{sc.subject_name}</td>
                        <td className="py-2.5 text-right font-mono text-xs">{sc.ca_score}</td>
                        <td className="py-2.5 text-right font-mono text-xs">{sc.exam_score}</td>
                        <td className="py-2.5 text-right font-mono font-semibold text-navy-950">{sc.total_score}</td>
                        <td className="py-2.5 text-center font-mono font-bold text-brand-600">{sc.grade_letter}</td>
                        <td className="py-2.5 text-right">
                          <Link
                            href={`/examinations/report-card/${sc.examination_id}/${sc.student_id}`}
                            className="neu-pill inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-navy-950"
                          >
                            <FileText className="size-3.5" /> View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'grading' && (
        <section className="neu-raised p-6">
          <h2 className="mb-1 text-base font-bold text-navy-950">School Grading Bands</h2>
          <p className="mb-4 text-xs text-slate-600">
            Stored per school in PostgreSQL. Every school defines its own score ranges, grade letters, and pass marks.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-2 font-semibold">Scale</th>
                  <th className="py-2 font-semibold">Score Range</th>
                  <th className="py-2 font-semibold">Grade</th>
                  <th className="py-2 font-semibold">Point</th>
                  <th className="py-2 font-semibold">Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/50">
                {bands.map((b, idx) => (
                  <tr key={`${b.scale_name}-${b.grade_letter}-${idx}`}>
                    <td className="py-2 text-xs text-slate-600">{b.scale_name}</td>
                    <td className="py-2 font-mono text-xs text-navy-950">{b.min_score} - {b.max_score}</td>
                    <td className="py-2 font-mono font-bold text-brand-600">{b.grade_letter}</td>
                    <td className="py-2 font-mono text-xs text-slate-700">{b.grade_point ?? '-'}</td>
                    <td className="py-2 text-slate-700">{b.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
