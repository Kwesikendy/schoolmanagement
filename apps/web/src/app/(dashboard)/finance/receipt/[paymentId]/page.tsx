import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { formatCurrencyGHS } from '@school360/shared';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { PrintButton } from '@/components/print-button';

export const dynamic = 'force-dynamic';

export default async function PaymentReceiptPage({
  params,
}: {
  params: Promise<{ paymentId: string }>;
}) {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['finance.view', 'finance.collect', 'finance.reconcile'])) {
    redirect('/dashboard');
  }

  const { paymentId } = await params;
  const schoolId = session.activeSchool.schoolId;

  const res = await getPool().query<{
    receipt_number: string;
    amount: string;
    payment_method: string;
    provider_reference: string | null;
    paid_at: Date;
    invoice_number: string;
    invoice_total: string;
    balance_due: string;
    student_name: string;
    admission_number: string;
    school_name: string;
    school_region: string;
  }>(
    `SELECT p.receipt_number, p.amount::text, p.payment_method, p.provider_reference, p.paid_at,
            i.invoice_number, b.total_amount::text AS invoice_total, b.balance_due::text,
            (s.first_name || ' ' || s.last_name) AS student_name, s.admission_number,
            sch.name AS school_name, sch.region AS school_region
       FROM public.payments p
       JOIN public.invoices i ON i.id = p.invoice_id
       JOIN public.v_invoice_balances b ON b.invoice_id = i.id
       JOIN public.students s ON s.id = p.student_id
       JOIN public.schools sch ON sch.id = p.school_id
      WHERE p.id = $1 AND p.school_id = $2`,
    [paymentId, schoolId],
  );
  const r = res.rows[0];
  if (!r) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="no-print flex items-center justify-between">
        <Link href="/finance" className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-950 hover:text-brand-600">
          <ArrowLeft className="size-4" /> Back to Finance
        </Link>
        <PrintButton />
      </div>

      <article className="neu-raised space-y-6 p-8">
        <header className="flex items-start justify-between border-b-2 border-navy-950 pb-4">
          <div>
            <h1 className="text-xl font-bold text-navy-950">{r.school_name}</h1>
            <p className="text-xs text-slate-600">{r.school_region}</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-xs font-semibold text-brand-600 uppercase">Official Fee Receipt</p>
            <p className="font-mono text-sm font-bold text-navy-950">{r.receipt_number}</p>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-[11px] font-semibold text-slate-500 uppercase">Received From</dt>
            <dd className="font-semibold text-navy-950">{r.student_name}</dd>
            <dd className="font-mono text-xs text-slate-600">{r.admission_number}</dd>
          </div>
          <div className="text-right">
            <dt className="text-[11px] font-semibold text-slate-500 uppercase">Payment Date (UTC)</dt>
            <dd className="font-mono text-navy-950">{new Date(r.paid_at).toISOString().replace('T', ' ').slice(0, 19)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-slate-500 uppercase">Invoice Reference</dt>
            <dd className="font-mono text-navy-950">{r.invoice_number}</dd>
          </div>
          <div className="text-right">
            <dt className="text-[11px] font-semibold text-slate-500 uppercase">Method</dt>
            <dd className="uppercase text-navy-950">
              {r.payment_method.replace('_', ' ')}
              {r.provider_reference ? ` (${r.provider_reference})` : ''}
            </dd>
          </div>
        </dl>

        <div className="divide-y divide-slate-300/70 border-y border-slate-400/70 py-2 text-sm">
          <div className="flex justify-between py-2">
            <span className="text-slate-600">Invoice Total</span>
            <span className="font-mono text-navy-950">{formatCurrencyGHS(Number(r.invoice_total))}</span>
          </div>
          <div className="flex justify-between py-2">
            <span className="font-semibold text-navy-950">Amount Paid (This Receipt)</span>
            <span className="font-mono text-lg font-bold text-success">{formatCurrencyGHS(Number(r.amount))}</span>
          </div>
          <div className="flex justify-between py-2">
            <span className="text-slate-600">Remaining Balance Due</span>
            <span className="font-mono font-semibold text-navy-950">{formatCurrencyGHS(Number(r.balance_due))}</span>
          </div>
        </div>

        <footer className="flex items-center justify-between text-xs text-slate-500">
          <span>Immutable ledger receipt generated by MasterMade School360</span>
          <span>Verified Server-Side</span>
        </footer>
      </article>
    </div>
  );
}
