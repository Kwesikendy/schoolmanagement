'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

export interface FinanceActionState {
  ok?: boolean;
  message?: string;
  error?: string;
}

const feeStructureSchema = z.object({
  fee_category_id: z.string().uuid(),
  class_id: z.string().uuid().optional().or(z.literal('')),
  name: z.string().trim().min(3).max(160),
  amount: z.coerce.number().min(0.01).max(1_000_000),
});

const issueInvoiceSchema = z.object({
  student_id: z.string().uuid(),
  fee_category_id: z.string().uuid(),
  description: z.string().trim().min(3).max(200),
  amount: z.coerce.number().min(0.01).max(1_000_000),
  discount_amount: z.coerce.number().min(0).max(1_000_000).default(0),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
});

const recordPaymentSchema = z.object({
  invoice_id: z.string().uuid(),
  amount: z.coerce.number().min(0.01).max(1_000_000),
  payment_method: z.enum([
    'cash',
    'bank_transfer',
    'mtn_momo',
    'telecel_cash',
    'at_money',
    'paystack',
    'cheque',
  ]),
  provider_reference: z.string().trim().max(120).optional().or(z.literal('')),
  idempotency_key: z.string().trim().min(8).max(128).optional(),
  notes: z.string().trim().max(300).optional().or(z.literal('')),
});

const adjustmentSchema = z.object({
  invoice_id: z.string().uuid(),
  adjustment_type: z.enum(['discount', 'scholarship', 'refund', 'reversal']),
  amount: z.coerce.number().min(0.01).max(1_000_000),
  reason: z.string().trim().min(4).max(300),
});

async function refreshInvoiceStatus(client: PoolClient, schoolId: string, invoiceId: string) {
  const balRes = await client.query<{ total_amount: string; gross_paid: string; refunded_amount: string; extra_credits: string; balance_due: string }>(
    `SELECT total_amount::text, gross_paid::text, refunded_amount::text, extra_credits::text, balance_due::text
       FROM public.v_invoice_balances
      WHERE invoice_id = $1 AND school_id = $2`,
    [invoiceId, schoolId],
  );
  const b = balRes.rows[0];
  if (!b) return;
  const netPaid = Number(b.gross_paid) - Number(b.refunded_amount);
  const balanceDue = Number(b.balance_due);
  const nextStatus = balanceDue <= 0 ? 'paid' : netPaid > 0 ? 'partially_paid' : 'issued';
  await client.query(
    `UPDATE public.invoices SET status = $3 WHERE id = $1 AND school_id = $2 AND status <> 'void'`,
    [invoiceId, schoolId, nextStatus],
  );
}

export async function createFeeStructureAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['finance.setup'])) return { error: 'Forbidden: finance.setup permission required.' };

  const parsed = feeStructureSchema.safeParse({
    fee_category_id: String(formData.get('fee_category_id') ?? ''),
    class_id: String(formData.get('class_id') ?? ''),
    name: String(formData.get('name') ?? ''),
    amount: formData.get('amount'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid fee structure.' };

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();
  const termRes = await pool.query<{ id: string }>(
    'SELECT id FROM public.academic_terms WHERE school_id = $1 AND is_current = true AND deleted_at IS NULL LIMIT 1',
    [schoolId],
  );

  const ins = await pool.query<{ id: string }>(
    `INSERT INTO public.fee_structures (school_id, academic_term_id, class_id, fee_category_id, name, amount, currency)
     VALUES ($1, $2, $3, $4, $5, $6, 'GHS')
     RETURNING id`,
    [
      schoolId,
      termRes.rows[0]?.id ?? null,
      parsed.data.class_id || null,
      parsed.data.fee_category_id,
      parsed.data.name,
      parsed.data.amount,
    ],
  );

  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'payment',
    action: 'finance.fee_structure_created',
    resourceType: 'fee_structure',
    resourceId: ins.rows[0]!.id,
    afterState: parsed.data,
  });

  revalidatePath('/finance');
  return { ok: true, message: `Fee structure "${parsed.data.name}" saved.` };
}

export async function issueInvoiceAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['finance.setup', 'finance.collect'])) {
    return { error: 'Forbidden: finance permission required to issue invoices.' };
  }

  const parsed = issueInvoiceSchema.safeParse({
    student_id: String(formData.get('student_id') ?? ''),
    fee_category_id: String(formData.get('fee_category_id') ?? ''),
    description: String(formData.get('description') ?? ''),
    amount: formData.get('amount'),
    discount_amount: formData.get('discount_amount') || 0,
    due_date: String(formData.get('due_date') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid invoice details.' };

  const d = parsed.data;
  if (d.discount_amount > d.amount) {
    return { error: 'Discount cannot exceed the invoice subtotal.' };
  }

  const schoolId = session.activeSchool.schoolId;
  const totalAmount = Math.round((d.amount - d.discount_amount) * 100) / 100;
  const invNumber = `INV-${session.activeSchool.schoolCode}-${new Date().getUTCFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const st = await client.query<{ id: string }>(
      'SELECT id FROM public.students WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL',
      [d.student_id, schoolId],
    );
    if (!st.rows[0]) {
      await client.query('ROLLBACK');
      return { error: 'Forbidden: Student does not belong to the active school.' };
    }

    const termRes = await client.query<{ id: string }>(
      'SELECT id FROM public.academic_terms WHERE school_id = $1 AND is_current = true AND deleted_at IS NULL LIMIT 1',
      [schoolId],
    );

    const inv = await client.query<{ id: string }>(
      `INSERT INTO public.invoices
         (school_id, student_id, academic_term_id, invoice_number, currency, subtotal_amount, discount_amount, total_amount, due_date, status, issued_by)
       VALUES ($1, $2, $3, $4, 'GHS', $5, $6, $7, $8::date, 'issued', $9)
       RETURNING id`,
      [
        schoolId,
        d.student_id,
        termRes.rows[0]?.id ?? null,
        invNumber,
        d.amount,
        d.discount_amount,
        totalAmount,
        d.due_date,
        session.userId,
      ],
    );
    const invoiceId = inv.rows[0]!.id;

    await client.query(
      `INSERT INTO public.invoice_items (school_id, invoice_id, fee_category_id, description, amount)
       VALUES ($1, $2, $3, $4, $5)`,
      [schoolId, invoiceId, d.fee_category_id, d.description, d.amount],
    );

    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'payment',
      action: 'finance.invoice_issued',
      resourceType: 'invoice',
      resourceId: invoiceId,
      afterState: { invoice_number: invNumber, total_amount: totalAmount },
    });

    revalidatePath('/finance');
    return { ok: true, message: `Invoice ${invNumber} issued (GHS ${totalAmount.toFixed(2)}).` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Failed to issue invoice.' };
  } finally {
    client.release();
  }
}

export async function recordPaymentAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['finance.collect'])) {
    return { error: 'Forbidden: finance.collect permission required.' };
  }

  const parsed = recordPaymentSchema.safeParse({
    invoice_id: String(formData.get('invoice_id') ?? ''),
    amount: formData.get('amount'),
    payment_method: String(formData.get('payment_method') ?? 'cash'),
    provider_reference: String(formData.get('provider_reference') ?? ''),
    idempotency_key: String(formData.get('idempotency_key') ?? '') || randomUUID(),
    notes: String(formData.get('notes') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid payment details.' };

  const d = parsed.data;
  const schoolId = session.activeSchool.schoolId;
  const idemKey = d.idempotency_key || randomUUID();
  const receiptNumber = `RCP-${session.activeSchool.schoolCode}-${new Date().getUTCFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    // Idempotency check
    const existing = await client.query<{ receipt_number: string }>(
      'SELECT receipt_number FROM public.payments WHERE school_id = $1 AND idempotency_key = $2',
      [schoolId, idemKey],
    );
    if (existing.rows[0]) {
      await client.query('ROLLBACK');
      return { ok: true, message: `Duplicate submission ignored; already recorded as receipt ${existing.rows[0].receipt_number}.` };
    }

    const invRes = await client.query<{ id: string; student_id: string; currency: string; status: string }>(
      `SELECT id, student_id, currency, status FROM public.invoices
        WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL FOR UPDATE`,
      [d.invoice_id, schoolId],
    );
    const inv = invRes.rows[0];
    if (!inv) {
      await client.query('ROLLBACK');
      return { error: 'Invoice not found for this school.' };
    }
    if (inv.status === 'void') {
      await client.query('ROLLBACK');
      return { error: 'Cannot record payment against a void invoice.' };
    }

    const payIns = await client.query<{ id: string }>(
      `INSERT INTO public.payments
         (school_id, invoice_id, student_id, receipt_number, amount, currency, payment_method, provider_reference, idempotency_key, status, recorded_by, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'completed', $10, $11)
       RETURNING id`,
      [
        schoolId,
        inv.id,
        inv.student_id,
        receiptNumber,
        d.amount,
        inv.currency,
        d.payment_method,
        d.provider_reference || null,
        idemKey,
        session.userId,
        d.notes || null,
      ],
    );

    await refreshInvoiceStatus(client, schoolId, inv.id);
    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'payment',
      action: 'finance.payment_recorded',
      resourceType: 'payment',
      resourceId: payIns.rows[0]!.id,
      afterState: { receipt_number: receiptNumber, amount: d.amount, method: d.payment_method },
    });

    revalidatePath('/finance');
    return { ok: true, message: `Payment recorded. Receipt ${receiptNumber} issued.` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Failed to record payment.' };
  } finally {
    client.release();
  }
}

export async function recordAdjustmentAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['finance.reconcile'])) {
    return { error: 'Forbidden: finance.reconcile permission required.' };
  }

  const parsed = adjustmentSchema.safeParse({
    invoice_id: String(formData.get('invoice_id') ?? ''),
    adjustment_type: String(formData.get('adjustment_type') ?? 'refund'),
    amount: formData.get('amount'),
    reason: String(formData.get('reason') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid adjustment.' };

  const schoolId = session.activeSchool.schoolId;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const adj = await client.query<{ id: string }>(
      `INSERT INTO public.financial_adjustments (school_id, invoice_id, adjustment_type, amount, currency, reason, approved_by)
       SELECT $1, i.id, $3, $4, i.currency, $5, $6
         FROM public.invoices i
        WHERE i.id = $2 AND i.school_id = $1 AND i.deleted_at IS NULL
       RETURNING id`,
      [
        schoolId,
        parsed.data.invoice_id,
        parsed.data.adjustment_type,
        parsed.data.amount,
        parsed.data.reason,
        session.userId,
      ],
    );
    if (!adj.rows[0]) {
      await client.query('ROLLBACK');
      return { error: 'Invoice not found for this school.' };
    }
    await refreshInvoiceStatus(client, schoolId, parsed.data.invoice_id);
    await client.query('COMMIT');

    await recordAudit({
      schoolId,
      actorId: session.userId,
      actorRole: session.activeSchool.roleKey,
      category: 'payment',
      action: `finance.adjustment_${parsed.data.adjustment_type}`,
      resourceType: 'financial_adjustment',
      resourceId: adj.rows[0].id,
      afterState: parsed.data,
    });

    revalidatePath('/finance');
    return { ok: true, message: `Recorded ${parsed.data.adjustment_type} adjustment of GHS ${parsed.data.amount.toFixed(2)}.` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Failed to record adjustment.' };
  } finally {
    client.release();
  }
}
