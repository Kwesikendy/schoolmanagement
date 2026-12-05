import { escapeCsvCell } from '@school360/shared';
import { apiError, requireApiAuth, requireApiPerm } from '@/lib/api-helpers';
import { getPool } from '@/lib/db';
import { recordAudit } from '@/lib/dev-session';

function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  if (!auth.session.activeSchool) {
    return apiError(400, 'ERR_NO_ACTIVE_SCHOOL', 'No active school workspace.');
  }

  const url = new URL(request.url);
  const type = url.searchParams.get('type') ?? 'students';
  const schoolId = auth.session.activeSchool.schoolId;
  const pool = getPool();

  let headers: string[] = [];
  let rows: Array<Record<string, unknown>> = [];

  if (type === 'students') {
    const err = requireApiPerm(auth.session, ['reports.export', 'students.view']);
    if (err) return err;
    headers = ['admission_number', 'first_name', 'last_name', 'gender', 'boarding_status', 'enrollment_status', 'class_name'];
    const res = await pool.query(
      `SELECT s.admission_number, s.first_name, s.last_name, s.gender, s.boarding_status, s.enrollment_status,
              COALESCE(c.name, 'Unassigned') AS class_name
         FROM public.students s
         LEFT JOIN public.classes c ON c.id = s.current_class_id
        WHERE s.school_id = $1 AND s.deleted_at IS NULL
        ORDER BY s.admission_number ASC`,
      [schoolId],
    );
    rows = res.rows;
  } else if (type === 'finance') {
    const err = requireApiPerm(auth.session, ['finance.view']);
    if (err) return err;
    headers = ['invoice_number', 'student_name', 'currency', 'total_amount', 'gross_paid', 'balance_due', 'status', 'due_date'];
    const res = await pool.query(
      `SELECT i.invoice_number, (s.first_name || ' ' || s.last_name) AS student_name,
              i.currency, b.total_amount::text, b.gross_paid::text, b.balance_due::text, i.status, i.due_date::text
         FROM public.invoices i
         JOIN public.v_invoice_balances b ON b.invoice_id = i.id
         JOIN public.students s ON s.id = i.student_id
        WHERE i.school_id = $1 AND i.deleted_at IS NULL
        ORDER BY i.created_at DESC`,
      [schoolId],
    );
    rows = res.rows;
  } else if (type === 'attendance') {
    const err = requireApiPerm(auth.session, ['attendance.view']);
    if (err) return err;
    headers = ['session_date', 'class_name', 'admission_number', 'student_name', 'status'];
    const res = await pool.query(
      `SELECT s.session_date::text, c.name AS class_name, st.admission_number,
              (st.first_name || ' ' || st.last_name) AS student_name, r.status
         FROM public.attendance_records r
         JOIN public.attendance_sessions s ON s.id = r.session_id
         JOIN public.classes c ON c.id = s.class_id
         JOIN public.students st ON st.id = r.student_id
        WHERE r.school_id = $1
        ORDER BY s.session_date DESC, st.admission_number ASC`,
      [schoolId],
    );
    rows = res.rows;
  } else if (type === 'scores') {
    const err = requireApiPerm(auth.session, ['results.view']);
    if (err) return err;
    headers = ['exam_name', 'admission_number', 'student_name', 'subject_name', 'ca_score', 'exam_score', 'total_score', 'grade_letter'];
    const res = await pool.query(
      `SELECT e.name AS exam_name, st.admission_number,
              (st.first_name || ' ' || st.last_name) AS student_name,
              sub.name AS subject_name, ss.ca_score::text, ss.exam_score::text, ss.total_score::text, ss.grade_letter
         FROM public.student_scores ss
         JOIN public.examinations e ON e.id = ss.examination_id
         JOIN public.students st ON st.id = ss.student_id
         JOIN public.subjects sub ON sub.id = ss.subject_id
        WHERE ss.school_id = $1
        ORDER BY e.created_at DESC, st.admission_number ASC`,
      [schoolId],
    );
    rows = res.rows;
  } else {
    return apiError(400, 'ERR_VALIDATION', 'Unsupported export type. Use students, finance, attendance, or scores.');
  }

  await recordAudit({
    schoolId,
    actorId: auth.session.userId,
    actorRole: auth.session.activeSchool.roleKey,
    category: 'admin',
    action: 'reports.csv_exported',
    resourceType: 'report',
    afterState: { type, row_count: rows.length },
  });

  const csv = toCsv(headers, rows);
  return new Response(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="school360-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
