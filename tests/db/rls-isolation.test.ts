import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startEmbeddedPostgres,
  withRlsContext,
  type EmbeddedPgHandle,
} from '../helpers/embedded-pg-runner';

let handle: EmbeddedPgHandle;
let accraSchoolId: string;
let kumasiSchoolId: string;
let accraAdminId: string;
let kumasiAdminId: string;
let kumasiStudentId: string;

beforeAll(async () => {
  handle = await startEmbeddedPostgres();

  const schools = await handle.pool.query<{ id: string; name: string }>(
    'SELECT id, name FROM public.schools WHERE deleted_at IS NULL',
  );
  accraSchoolId = schools.rows.find((s) => s.name.includes('Accra'))?.id ?? '';
  kumasiSchoolId = schools.rows.find((s) => s.name.includes('Kumasi'))?.id ?? '';
  expect(accraSchoolId).toBeTruthy();
  expect(kumasiSchoolId).toBeTruthy();

  const users = await handle.pool.query<{ id: string; email: string }>(
    `SELECT id, email FROM public.profiles
      WHERE email IN ('admin@accra.school360.test', 'admin@kumasi.school360.test')`,
  );
  accraAdminId = users.rows.find((u) => u.email === 'admin@accra.school360.test')?.id ?? '';
  kumasiAdminId = users.rows.find((u) => u.email === 'admin@kumasi.school360.test')?.id ?? '';
  expect(accraAdminId).toBeTruthy();
  expect(kumasiAdminId).toBeTruthy();

  const ks = await handle.pool.query<{ id: string }>(
    'SELECT id FROM public.students WHERE school_id = $1 AND deleted_at IS NULL LIMIT 1',
    [kumasiSchoolId],
  );
  kumasiStudentId = ks.rows[0]?.id ?? '';
  expect(kumasiStudentId).toBeTruthy();
}, 30_000);

afterAll(async () => {
  await handle?.stop();
});

describe('PostgreSQL RLS & Multi-Tenant Isolation', () => {
  it('enables RLS and defines explicit policies on every public table', async () => {
    const res = await handle.pool.query<{ tablename: string; rowsecurity: boolean; policies: string }>(
      `SELECT t.tablename, t.rowsecurity,
              (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename) AS policies
         FROM pg_tables t
        WHERE t.schemaname = 'public'`,
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(56);
    for (const row of res.rows) {
      expect(row.rowsecurity, `RLS disabled on ${row.tablename}`).toBe(true);
      expect(Number(row.policies), `No RLS policies on ${row.tablename}`).toBeGreaterThan(0);
    }
  });

  it('blocks anonymous role from reading tenant tables', async () => {
    for (const table of ['schools', 'campuses', 'students', 'staff', 'audit_logs']) {
      await withRlsContext(
        handle.pool,
        { role: 'anon' },
        async (client) => {
          try {
            const res = await client.query(`SELECT id FROM public.${table} LIMIT 5`);
            expect(res.rows.length, `anon read leaked rows from ${table}`).toBe(0);
          } catch (err) {
            expect(String(err)).toMatch(/permission denied/i);
          }
        },
        { commit: false },
      );
    }
  });

  it('isolates SELECT queries between School A (Accra) and School B (Kumasi)', async () => {
    await withRlsContext(
      handle.pool,
      { role: 'authenticated', sub: accraAdminId, email: 'admin@accra.school360.test' },
      async (client) => {
        const ownStudents = await client.query('SELECT id, school_id FROM public.students');
        expect(ownStudents.rows.length).toBeGreaterThan(0);
        expect(ownStudents.rows.every((r) => r.school_id === accraSchoolId)).toBe(true);

        const crossStudents = await client.query('SELECT id FROM public.students WHERE school_id = $1', [
          kumasiSchoolId,
        ]);
        expect(crossStudents.rows.length).toBe(0);

        const crossStaff = await client.query('SELECT id FROM public.staff WHERE school_id = $1', [
          kumasiSchoolId,
        ]);
        expect(crossStaff.rows.length).toBe(0);
      },
      { commit: false },
    );

    await withRlsContext(
      handle.pool,
      { role: 'authenticated', sub: kumasiAdminId, email: 'admin@kumasi.school360.test' },
      async (client) => {
        const ownStudents = await client.query('SELECT id, school_id FROM public.students');
        expect(ownStudents.rows.length).toBeGreaterThan(0);
        expect(ownStudents.rows.every((r) => r.school_id === kumasiSchoolId)).toBe(true);

        const crossStudents = await client.query('SELECT id FROM public.students WHERE school_id = $1', [
          accraSchoolId,
        ]);
        expect(crossStudents.rows.length).toBe(0);
      },
      { commit: false },
    );
  });

  it('rejects cross-tenant INSERT into another school via RLS WITH CHECK', async () => {
    await expect(
      withRlsContext(
        handle.pool,
        { role: 'authenticated', sub: accraAdminId, email: 'admin@accra.school360.test' },
        async (client) => {
          await client.query(
            `INSERT INTO public.students
               (school_id, admission_number, first_name, last_name, gender, date_of_birth)
             VALUES ($1, 'HACK-001', 'Cross', 'Tenant', 'male', '2012-01-01')`,
            [kumasiSchoolId],
          );
        },
        { commit: false },
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('prevents cross-tenant UPDATE and DELETE on another school student', async () => {
    await withRlsContext(
      handle.pool,
      { role: 'authenticated', sub: accraAdminId, email: 'admin@accra.school360.test' },
      async (client) => {
        const upd = await client.query(
          `UPDATE public.students SET first_name = 'Tampered' WHERE id = $1`,
          [kumasiStudentId],
        );
        expect(upd.rowCount).toBe(0);

        const del = await client.query(`DELETE FROM public.students WHERE id = $1`, [kumasiStudentId]);
        expect(del.rowCount).toBe(0);
      },
      { commit: false },
    );
  });

  it('enforces append-only immutability on audit_logs', async () => {
    // Ensure at least one audit log row exists for Accra
    const seedLog = await handle.pool.query<{ id: string }>(
      `INSERT INTO public.audit_logs (school_id, actor_id, actor_role, event_category, action)
       VALUES ($1, $2, 'school_admin', 'auth', 'test.immutability_probe')
       RETURNING id`,
      [accraSchoolId, accraAdminId],
    );
    const logId = seedLog.rows[0]!.id;

    await withRlsContext(
      handle.pool,
      { role: 'authenticated', sub: accraAdminId, email: 'admin@accra.school360.test' },
      async (client) => {
        // UPDATE must either fail or affect 0 rows
        try {
          const upd = await client.query(
            `UPDATE public.audit_logs SET action = 'tampered' WHERE id = $1`,
            [logId],
          );
          expect(upd.rowCount).toBe(0);
        } catch (err) {
          expect(String(err)).toMatch(/permission|immutable|policy|denied/i);
        }

        // DELETE must either fail or affect 0 rows
        try {
          const del = await client.query(`DELETE FROM public.audit_logs WHERE id = $1`, [logId]);
          expect(del.rowCount).toBe(0);
        } catch (err) {
          expect(String(err)).toMatch(/permission|immutable|policy|denied/i);
        }
      },
      { commit: false },
    );
  });

  it('blocks cross-tenant private storage object inserts via storage.objects RLS', async () => {
    await expect(
      withRlsContext(
        handle.pool,
        { role: 'authenticated', sub: accraAdminId, email: 'admin@accra.school360.test' },
        async (client) => {
          await client.query(
            `INSERT INTO storage.objects (bucket_id, name, owner)
             VALUES ('student-documents', $1, $2)`,
            [`schools/${kumasiSchoolId}/students/fake.pdf`, accraAdminId],
          );
        },
        { commit: false },
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('rejects cross-tenant INSERT into Phase 3 guardians and admissions tables', async () => {
    await expect(
      withRlsContext(
        handle.pool,
        { role: 'authenticated', sub: accraAdminId, email: 'admin@accra.school360.test' },
        async (client) => {
          await client.query(
            `INSERT INTO public.guardians (school_id, first_name, last_name, phone_e164)
             VALUES ($1, 'Cross', 'Guardian', '+233244999999')`,
            [kumasiSchoolId],
          );
        },
        { commit: false },
      ),
    ).rejects.toThrow(/row-level security/i);

    await expect(
      withRlsContext(
        handle.pool,
        { role: 'authenticated', sub: accraAdminId, email: 'admin@accra.school360.test' },
        async (client) => {
          await client.query(
            `INSERT INTO public.admissions
               (school_id, application_number, first_name, last_name, gender, date_of_birth, guardian_name, guardian_phone_e164)
             VALUES ($1, 'APP-CROSS-1', 'Cross', 'Applicant', 'male', '2012-01-01', 'Parent', '+233244999999')`,
            [kumasiSchoolId],
          );
        },
        { commit: false },
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('blocks silent score mutation once an examination is published (DB trigger)', async () => {
    const scaleRes = await handle.pool.query<{ id: string }>(
      'SELECT id FROM public.grading_scales WHERE school_id = $1 LIMIT 1',
      [accraSchoolId],
    );
    const subRes = await handle.pool.query<{ id: string }>(
      'SELECT id FROM public.subjects WHERE school_id = $1 LIMIT 1',
      [accraSchoolId],
    );
    const stuRes = await handle.pool.query<{ id: string }>(
      'SELECT id FROM public.students WHERE school_id = $1 LIMIT 1',
      [accraSchoolId],
    );

    const client = await handle.pool.connect();
    try {
      await client.query('BEGIN');
      const exam = await client.query<{ id: string }>(
        `INSERT INTO public.examinations (school_id, grading_scale_id, name, ca_weight, exam_weight, status)
         VALUES ($1, $2, 'Published Lock Test Exam', 30, 70, 'published') RETURNING id`,
        [accraSchoolId, scaleRes.rows[0]!.id],
      );
      await expect(
        client.query(
          `INSERT INTO public.student_scores (school_id, examination_id, student_id, subject_id, ca_score, exam_score, total_score)
           VALUES ($1, $2, $3, $4, 80, 90, 87)`,
          [accraSchoolId, exam.rows[0]!.id, stuRes.rows[0]!.id, subRes.rows[0]!.id],
        ),
      ).rejects.toThrow(/published examination/i);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  });

  it('enforces immutable payments ledger and rejects duplicate idempotency keys (Phase 5)', async () => {
    const stuRes = await handle.pool.query<{ id: string }>(
      'SELECT id FROM public.students WHERE school_id = $1 LIMIT 1',
      [accraSchoolId],
    );
    const client = await handle.pool.connect();
    try {
      await client.query('BEGIN');
      const inv = await client.query<{ id: string }>(
        `INSERT INTO public.invoices
           (school_id, student_id, invoice_number, currency, subtotal_amount, discount_amount, total_amount, due_date, status, issued_by)
         VALUES ($1, $2, 'INV-TEST-IMM-1', 'GHS', 1000.00, 0, 1000.00, '2026-12-31', 'issued', $3)
         RETURNING id`,
        [accraSchoolId, stuRes.rows[0]!.id, accraAdminId],
      );
      const pay = await client.query<{ id: string }>(
        `INSERT INTO public.payments
           (school_id, invoice_id, student_id, receipt_number, amount, currency, payment_method, idempotency_key, status, recorded_by)
         VALUES ($1, $2, $3, 'RCP-TEST-IMM-1', 400.00, 'GHS', 'mtn_momo', 'idem-unique-key-1', 'completed', $4)
         RETURNING id`,
        [accraSchoolId, inv.rows[0]!.id, stuRes.rows[0]!.id, accraAdminId],
      );

      // 1. Duplicate idempotency key must fail
      await client.query('SAVEPOINT sp_dup');
      await expect(
        client.query(
          `INSERT INTO public.payments
             (school_id, invoice_id, student_id, receipt_number, amount, currency, payment_method, idempotency_key, status, recorded_by)
           VALUES ($1, $2, $3, 'RCP-TEST-IMM-2', 400.00, 'GHS', 'mtn_momo', 'idem-unique-key-1', 'completed', $4)`,
          [accraSchoolId, inv.rows[0]!.id, stuRes.rows[0]!.id, accraAdminId],
        ),
      ).rejects.toThrow(/duplicate key/i);
      await client.query('ROLLBACK TO SAVEPOINT sp_dup');

      // 2. Updating payment amount must fail
      await client.query('SAVEPOINT sp_upd');
      await expect(
        client.query('UPDATE public.payments SET amount = 999.00 WHERE id = $1', [pay.rows[0]!.id]),
      ).rejects.toThrow(/immutable/i);
      await client.query('ROLLBACK TO SAVEPOINT sp_upd');

      // 3. Deleting a completed payment must fail
      await client.query('SAVEPOINT sp_del');
      await expect(
        client.query('DELETE FROM public.payments WHERE id = $1', [pay.rows[0]!.id]),
      ).rejects.toThrow(/immutable/i);
      await client.query('ROLLBACK TO SAVEPOINT sp_del');

      // 4. Derived balance view calculates exact remaining balance (1000 - 400 = 600)
      const bal = await client.query<{ balance_due: string }>(
        'SELECT balance_due::text FROM public.v_invoice_balances WHERE invoice_id = $1',
        [inv.rows[0]!.id],
      );
      expect(Number(bal.rows[0]!.balance_due)).toBe(600);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  });

  it('blocks teachers from reading restricted payroll_records via RLS (Phase 6)', async () => {
    const teacherRes = await handle.pool.query<{ id: string }>(
      "SELECT id FROM public.profiles WHERE email = 'teacher@accra.school360.test' LIMIT 1",
    );
    const teacherId = teacherRes.rows[0]?.id ?? '';
    expect(teacherId).toBeTruthy();

    await withRlsContext(
      handle.pool,
      { role: 'authenticated', sub: teacherId, email: 'teacher@accra.school360.test' },
      async (client) => {
        const res = await client.query('SELECT id FROM public.payroll_records');
        expect(res.rows.length).toBe(0);
      },
      { commit: false },
    );
  });
});
