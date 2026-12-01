import { redirect } from 'next/navigation';
import { BookOpen, ShieldAlert } from 'lucide-react';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { AssignmentForm } from './assignment-form';

export const dynamic = 'force-dynamic';

export default async function AssignmentsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['academics.view', 'results.enter'])) {
    return (
      <div className="neu-raised max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-bold">403 - Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to access assignments.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const canCreate = hasAnyPerm(session, ['academics.setup.manage', 'results.enter']);

  const [classesRes, subjectsRes, listRes] = await Promise.all([
    pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
      [schoolId],
    ),
    pool.query<{ id: string; code: string; name: string }>(
      'SELECT id, code, name FROM public.subjects WHERE school_id = $1 AND deleted_at IS NULL ORDER BY code ASC',
      [schoolId],
    ),
    pool.query<{
      id: string;
      title: string;
      instructions: string;
      due_at: Date;
      max_score: string;
      class_name: string;
      subject_name: string;
    }>(
      `SELECT a.id, a.title, a.instructions, a.due_at, a.max_score::text,
              c.name AS class_name, sub.name AS subject_name
         FROM public.assignments a
         JOIN public.classes c ON c.id = a.class_id
         JOIN public.subjects sub ON sub.id = a.subject_id
        WHERE a.school_id = $1 AND a.deleted_at IS NULL
        ORDER BY a.due_at DESC
        LIMIT 30`,
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-300/70 pb-4">
        <h1 className="text-2xl font-bold text-navy-950">Assignments &amp; Homework</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create and track classwork and homework deadlines for {session.activeSchool.schoolName}.
        </p>
      </header>

      {canCreate && classesRes.rows.length > 0 && subjectsRes.rows.length > 0 && (
        <AssignmentForm classes={classesRes.rows} subjects={subjectsRes.rows} />
      )}

      <section className="neu-raised p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-navy-950">
          <BookOpen className="size-4 text-brand-600" /> Published Assignments ({listRes.rows.length})
        </h2>
        {listRes.rows.length === 0 ? (
          <p className="text-sm text-slate-600">No assignments published yet.</p>
        ) : (
          <div className="divide-y divide-slate-300/60">
            {listRes.rows.map((a) => (
              <div key={a.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                <div>
                  <p className="font-semibold text-navy-950">{a.title}</p>
                  <p className="text-xs text-slate-600">
                    {a.class_name} | {a.subject_name} | Max {a.max_score} pts
                  </p>
                  {a.instructions && <p className="mt-1 text-xs text-slate-500">{a.instructions}</p>}
                </div>
                <span className="font-mono text-xs text-slate-600">
                  Due {new Date(a.due_at).toISOString().slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
