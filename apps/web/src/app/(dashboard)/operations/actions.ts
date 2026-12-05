'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

export interface OpsState {
  ok?: boolean;
  message?: string;
  error?: string;
}

const bookSchema = z.object({
  title: z.string().trim().min(2).max(200),
  author: z.string().trim().min(2).max(140),
  isbn: z.string().trim().max(32).optional().or(z.literal('')),
  category: z.string().trim().max(80).default('General'),
  total_copies: z.coerce.number().int().min(1).max(10000),
});

const loanSchema = z.object({
  book_id: z.string().uuid(),
  borrower_name: z.string().trim().min(2).max(160),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
});

const vehicleSchema = z.object({
  registration_number: z.string().trim().min(3).max(32),
  model: z.string().trim().min(2).max(100),
  capacity: z.coerce.number().int().min(1).max(120),
  driver_name: z.string().trim().min(2).max(140),
  driver_phone: z.string().trim().max(24).optional().or(z.literal('')),
});

const routeSchema = z.object({
  vehicle_id: z.string().uuid().optional().or(z.literal('')),
  route_name: z.string().trim().min(2).max(140),
  stops_summary: z.string().trim().max(400).default(''),
  term_fee: z.coerce.number().min(0).max(100000),
});

const inventorySchema = z.object({
  sku: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().max(80).default('Supplies'),
  quantity_on_hand: z.coerce.number().int().min(0).max(1000000),
  reorder_level: z.coerce.number().int().min(0).max(100000).default(5),
  unit_cost: z.coerce.number().min(0).max(1000000).default(0),
  location: z.string().trim().max(120).optional().or(z.literal('')),
});

const stockTxSchema = z.object({
  item_id: z.string().uuid(),
  tx_type: z.enum(['purchase', 'issue', 'return']),
  quantity: z.coerce.number().int().min(1).max(100000),
  notes: z.string().trim().max(200).optional().or(z.literal('')),
});

export async function addBookAction(_prev: OpsState, formData: FormData): Promise<OpsState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['library.manage'])) return { error: 'Forbidden: library.manage required.' };

  const parsed = bookSchema.safeParse({
    title: String(formData.get('title') ?? ''),
    author: String(formData.get('author') ?? ''),
    isbn: String(formData.get('isbn') ?? ''),
    category: String(formData.get('category') ?? 'General'),
    total_copies: formData.get('total_copies'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid book details.' };

  const schoolId = session.activeSchool.schoolId;
  const ins = await getPool().query<{ id: string }>(
    `INSERT INTO public.library_books (school_id, isbn, title, author, category, total_copies, available_copies)
     VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`,
    [schoolId, parsed.data.isbn || null, parsed.data.title, parsed.data.author, parsed.data.category, parsed.data.total_copies],
  );
  await recordAudit({
    schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'library.book_added',
    resourceType: 'library_book',
    resourceId: ins.rows[0]!.id,
  });
  revalidatePath('/operations');
  return { ok: true, message: `Added "${parsed.data.title}" (${parsed.data.total_copies} copies).` };
}

export async function issueLoanAction(_prev: OpsState, formData: FormData): Promise<OpsState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['library.manage'])) return { error: 'Forbidden: library.manage required.' };

  const parsed = loanSchema.safeParse({
    book_id: String(formData.get('book_id') ?? ''),
    borrower_name: String(formData.get('borrower_name') ?? ''),
    due_date: String(formData.get('due_date') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid loan details.' };

  const schoolId = session.activeSchool.schoolId;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const book = await client.query<{ available_copies: number }>(
      'SELECT available_copies FROM public.library_books WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL FOR UPDATE',
      [parsed.data.book_id, schoolId],
    );
    if (!book.rows[0] || book.rows[0].available_copies < 1) {
      await client.query('ROLLBACK');
      return { error: 'No available copies left to borrow.' };
    }
    await client.query('UPDATE public.library_books SET available_copies = available_copies - 1 WHERE id = $1', [
      parsed.data.book_id,
    ]);
    await client.query(
      `INSERT INTO public.book_loans (school_id, book_id, borrower_name, due_date, status, issued_by)
       VALUES ($1, $2, $3, $4::date, 'borrowed', $5)`,
      [schoolId, parsed.data.book_id, parsed.data.borrower_name, parsed.data.due_date, session.userId],
    );
    await client.query('COMMIT');
    revalidatePath('/operations');
    return { ok: true, message: `Book loaned to ${parsed.data.borrower_name}.` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Loan failed.' };
  } finally {
    client.release();
  }
}

export async function returnLoanAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.activeSchool || !hasAnyPerm(session, ['library.manage'])) return;
  const loanId = String(formData.get('loan_id') ?? '');
  if (!z.string().uuid().safeParse(loanId).success) return;

  const schoolId = session.activeSchool.schoolId;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const loan = await client.query<{ book_id: string }>(
      `UPDATE public.book_loans
          SET status = 'returned', returned_at = now()
        WHERE id = $1 AND school_id = $2 AND status <> 'returned'
        RETURNING book_id`,
      [loanId, schoolId],
    );
    if (loan.rows[0]) {
      await client.query(
        'UPDATE public.library_books SET available_copies = LEAST(total_copies, available_copies + 1) WHERE id = $1',
        [loan.rows[0].book_id],
      );
    }
    await client.query('COMMIT');
    revalidatePath('/operations');
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
  } finally {
    client.release();
  }
}

export async function addVehicleAction(_prev: OpsState, formData: FormData): Promise<OpsState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['transport.manage'])) return { error: 'Forbidden: transport.manage required.' };

  const parsed = vehicleSchema.safeParse({
    registration_number: String(formData.get('registration_number') ?? ''),
    model: String(formData.get('model') ?? ''),
    capacity: formData.get('capacity'),
    driver_name: String(formData.get('driver_name') ?? ''),
    driver_phone: String(formData.get('driver_phone') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid vehicle details.' };

  try {
    await getPool().query(
      `INSERT INTO public.vehicles (school_id, registration_number, model, capacity, driver_name, driver_phone)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        session.activeSchool.schoolId,
        parsed.data.registration_number.toUpperCase(),
        parsed.data.model,
        parsed.data.capacity,
        parsed.data.driver_name,
        parsed.data.driver_phone || null,
      ],
    );
    revalidatePath('/operations');
    return { ok: true, message: `Vehicle ${parsed.data.registration_number.toUpperCase()} added.` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to add vehicle.' };
  }
}

export async function addRouteAction(_prev: OpsState, formData: FormData): Promise<OpsState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['transport.manage'])) return { error: 'Forbidden: transport.manage required.' };

  const parsed = routeSchema.safeParse({
    vehicle_id: String(formData.get('vehicle_id') ?? ''),
    route_name: String(formData.get('route_name') ?? ''),
    stops_summary: String(formData.get('stops_summary') ?? ''),
    term_fee: formData.get('term_fee') || 0,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid route details.' };

  await getPool().query(
    `INSERT INTO public.transport_routes (school_id, vehicle_id, route_name, stops_summary, term_fee, currency)
     VALUES ($1, $2, $3, $4, $5, 'GHS')`,
    [
      session.activeSchool.schoolId,
      parsed.data.vehicle_id || null,
      parsed.data.route_name,
      parsed.data.stops_summary,
      parsed.data.term_fee,
    ],
  );
  revalidatePath('/operations');
  return { ok: true, message: `Route "${parsed.data.route_name}" added.` };
}

export async function addInventoryItemAction(_prev: OpsState, formData: FormData): Promise<OpsState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['inventory.manage'])) return { error: 'Forbidden: inventory.manage required.' };

  const parsed = inventorySchema.safeParse({
    sku: String(formData.get('sku') ?? ''),
    name: String(formData.get('name') ?? ''),
    category: String(formData.get('category') ?? 'Supplies'),
    quantity_on_hand: formData.get('quantity_on_hand') || 0,
    reorder_level: formData.get('reorder_level') || 5,
    unit_cost: formData.get('unit_cost') || 0,
    location: String(formData.get('location') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid inventory item.' };

  try {
    await getPool().query(
      `INSERT INTO public.inventory_items (school_id, sku, name, category, quantity_on_hand, reorder_level, unit_cost, location)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        session.activeSchool.schoolId,
        parsed.data.sku.toUpperCase(),
        parsed.data.name,
        parsed.data.category,
        parsed.data.quantity_on_hand,
        parsed.data.reorder_level,
        parsed.data.unit_cost,
        parsed.data.location || null,
      ],
    );
    revalidatePath('/operations');
    return { ok: true, message: `Item "${parsed.data.name}" (${parsed.data.sku.toUpperCase()}) added.` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to add inventory item.' };
  }
}

export async function recordStockMovementAction(_prev: OpsState, formData: FormData): Promise<OpsState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school.' };
  if (!hasAnyPerm(session, ['inventory.manage'])) return { error: 'Forbidden: inventory.manage required.' };

  const parsed = stockTxSchema.safeParse({
    item_id: String(formData.get('item_id') ?? ''),
    tx_type: String(formData.get('tx_type') ?? 'purchase'),
    quantity: formData.get('quantity'),
    notes: String(formData.get('notes') ?? ''),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid stock transaction.' };

  const schoolId = session.activeSchool.schoolId;
  const delta = parsed.data.tx_type === 'issue' ? -parsed.data.quantity : parsed.data.quantity;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const item = await client.query<{ quantity_on_hand: number }>(
      'SELECT quantity_on_hand FROM public.inventory_items WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL FOR UPDATE',
      [parsed.data.item_id, schoolId],
    );
    if (!item.rows[0]) {
      await client.query('ROLLBACK');
      return { error: 'Inventory item not found.' };
    }
    if (item.rows[0].quantity_on_hand + delta < 0) {
      await client.query('ROLLBACK');
      return { error: 'Insufficient stock on hand for this issuance.' };
    }
    await client.query('UPDATE public.inventory_items SET quantity_on_hand = quantity_on_hand + $2 WHERE id = $1', [
      parsed.data.item_id,
      delta,
    ]);
    await client.query(
      `INSERT INTO public.inventory_transactions (school_id, item_id, tx_type, quantity, notes, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [schoolId, parsed.data.item_id, parsed.data.tx_type, parsed.data.quantity, parsed.data.notes || null, session.userId],
    );
    await client.query('COMMIT');
    revalidatePath('/operations');
    return { ok: true, message: `Recorded stock ${parsed.data.tx_type} of ${parsed.data.quantity} unit(s).` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    return { error: err instanceof Error ? err.message : 'Stock movement failed.' };
  } finally {
    client.release();
  }
}
