import { redirect } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { formatCurrencyGHS } from '@school360/shared';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { FinanceWorkspace } from './finance-workspace';

export const dynamic = 'force-dynamic';

export default async function FinancePage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['finance.view', 'finance.setup', 'finance.collect', 'finance.reconcile'])) {
    return (
      <div className="neu-raised max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-bold">403 - Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to access school financial records.</p>
      </div>
    );
  }

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [summaryRes, invoicesRes, paymentsRes, structuresRes, categoriesRes, classesRes, studentsRes] =
    await Promise.all([
      pool.query<{ billed: string; collected: string; outstanding: string }>(
        `SELECT COALESCE(SUM(total_amount), 0)::text AS billed,
                COALESCE(SUM(gross_paid - refunded_amount), 0)::text AS collected,
                COALESCE(SUM(balance_due), 0)::text AS outstanding
           FROM public.v_invoice_balances
          WHERE school_id = $1`,
        [schoolId],
      ),
      pool.query<{
        id: string;
        invoice_number: string;
        student_name: string;
        admission_number: string;
        total_amount: string;
        gross_paid: string;
        balance_due: string;
        due_date: string;
        status: string;
      }>(
        `SELECT i.id, i.invoice_number,
                (s.first_name || ' ' || s.last_name) AS student_name,
                s.admission_number,
                b.total_amount::text, b.gross_paid::text, b.balance_due::text,
                i.due_date::text, i.status
           FROM public.invoices i
           JOIN public.v_invoice_balances b ON b.invoice_id = i.id
           JOIN public.students s ON s.id = i.student_id
          WHERE i.school_id = $1 AND i.deleted_at IS NULL
          ORDER BY i.created_at DESC
          LIMIT 50`,
        [schoolId],
      ),
      pool.query<{
        id: string;
        receipt_number: string;
        invoice_number: string;
        student_name: string;
        amount: string;
        payment_method: string;
        provider_reference: string | null;
        paid_at: Date;
      }>(
        `SELECT p.id, p.receipt_number, i.invoice_number,
                (s.first_name || ' ' || s.last_name) AS student_name,
                p.amount::text, p.payment_method, p.provider_reference, p.paid_at
           FROM public.payments p
           JOIN public.invoices i ON i.id = p.invoice_id
           JOIN public.students s ON s.id = p.student_id
          WHERE p.school_id = $1
          ORDER BY p.paid_at DESC
          LIMIT 50`,
        [schoolId],
      ),
      pool.query<{
        id: string;
        name: string;
        category_name: string;
        class_name: string | null;
        amount: string;
        currency: string;
      }>(
        `SELECT fs.id, fs.name, fc.name AS category_name, c.name AS class_name, fs.amount::text, fs.currency
           FROM public.fee_structures fs
           JOIN public.fee_categories fc ON fc.id = fs.fee_category_id
           LEFT JOIN public.classes c ON c.id = fs.class_id
          WHERE fs.school_id = $1 AND fs.deleted_at IS NULL
          ORDER BY fs.created_at DESC`,
        [schoolId],
      ),
      pool.query<{ id: string; code: string; name: string }>(
        'SELECT id, code, name FROM public.fee_categories WHERE school_id = $1 AND deleted_at IS NULL ORDER BY code ASC',
        [schoolId],
      ),
      pool.query<{ id: string; name: string }>(
        'SELECT id, name FROM public.classes WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
        [schoolId],
      ),
      pool.query<{ id: string; admission_number: string; first_name: string; last_name: string }>(
        `SELECT id, admission_number, first_name, last_name
           FROM public.students
          WHERE school_id = $1 AND deleted_at IS NULL AND enrollment_status = 'active'
          ORDER BY admission_number ASC`,
        [schoolId],
      ),
    ]);

  const billed = Number(summaryRes.rows[0]?.billed ?? 0);
  const collected = Number(summaryRes.rows[0]?.collected ?? 0);
  const outstanding = Number(summaryRes.rows[0]?.outstanding ?? 0);
  const rate = billed > 0 ? Math.round((collected / billed) * 100) : 0;

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-300/70 pb-4">
        <h1 className="text-2xl font-bold text-navy-950">School Fees &amp; Financial Management</h1>
        <p className="mt-1 text-sm text-slate-600">
          Immutable payment ledger, derived balances, partial payments, and printable receipts for {session.activeSchool.schoolName}.
        </p>
      </header>

      <section className="neu-raised grid gap-6 p-6 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Total Billed</p>
          <p className="mt-1 font-mono text-2xl font-bold text-navy-950">{formatCurrencyGHS(billed)}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">Net Collected</p>
          <p className="mt-1 font-mono text-2xl font-bold text-success">{formatCurrencyGHS(collected)}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">Outstanding Balance</p>
          <p className="mt-1 font-mono text-2xl font-bold text-danger">{formatCurrencyGHS(outstanding)}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">Collection Rate</p>
          <p className="mt-1 font-mono text-2xl font-bold text-brand-600">{rate}%</p>
        </div>
      </section>

      <FinanceWorkspace
        invoices={invoicesRes.rows}
        payments={paymentsRes.rows.map((p) => ({ ...p, paid_at: new Date(p.paid_at).toISOString() }))}
        structures={structuresRes.rows}
        categories={categoriesRes.rows}
        classes={classesRes.rows}
        students={studentsRes.rows.map((s) => ({
          id: s.id,
          label: `${s.admission_number} - ${s.first_name} ${s.last_name}`,
        }))}
        canSetup={hasAnyPerm(session, ['finance.setup'])}
        canCollect={hasAnyPerm(session, ['finance.collect'])}
        canReconcile={hasAnyPerm(session, ['finance.reconcile'])}
      />
    </div>
  );
}
