import { redirect } from 'next/navigation';
import { getPool } from '@/lib/db';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';
import { OpsWorkspace } from './ops-workspace';

export const dynamic = 'force-dynamic';

export default async function OperationsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');

  const schoolId = session.activeSchool.schoolId;
  const pool = getPool();

  const [booksRes, loansRes, vehiclesRes, routesRes, invRes] = await Promise.all([
    pool.query<{ id: string; isbn: string | null; title: string; author: string; category: string; total_copies: number; available_copies: number }>(
      'SELECT id, isbn, title, author, category, total_copies, available_copies FROM public.library_books WHERE school_id = $1 AND deleted_at IS NULL ORDER BY title ASC',
      [schoolId],
    ),
    pool.query<{ id: string; book_title: string; borrower_name: string; due_date: string; status: string }>(
      `SELECT l.id, b.title AS book_title, l.borrower_name, l.due_date::text, l.status
         FROM public.book_loans l
         JOIN public.library_books b ON b.id = l.book_id
        WHERE l.school_id = $1
        ORDER BY l.borrowed_at DESC LIMIT 30`,
      [schoolId],
    ),
    pool.query<{ id: string; registration_number: string; model: string; capacity: number; driver_name: string; driver_phone: string | null; status: string }>(
      'SELECT id, registration_number, model, capacity, driver_name, driver_phone, status FROM public.vehicles WHERE school_id = $1 AND deleted_at IS NULL ORDER BY registration_number ASC',
      [schoolId],
    ),
    pool.query<{ id: string; route_name: string; stops_summary: string; term_fee: string; vehicle_reg: string | null }>(
      `SELECT r.id, r.route_name, r.stops_summary, r.term_fee::text, v.registration_number AS vehicle_reg
         FROM public.transport_routes r
         LEFT JOIN public.vehicles v ON v.id = r.vehicle_id
        WHERE r.school_id = $1 AND r.deleted_at IS NULL
        ORDER BY r.route_name ASC`,
      [schoolId],
    ),
    pool.query<{ id: string; sku: string; name: string; category: string; quantity_on_hand: number; reorder_level: number; unit_cost: string; location: string | null }>(
      'SELECT id, sku, name, category, quantity_on_hand, reorder_level, unit_cost::text, location FROM public.inventory_items WHERE school_id = $1 AND deleted_at IS NULL ORDER BY name ASC',
      [schoolId],
    ),
  ]);

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-300/70 pb-4">
        <h1 className="text-2xl font-bold text-navy-950">Campus Operations</h1>
        <p className="mt-1 text-sm text-slate-600">
          Library catalogue and loans, transport fleet and routes, and school inventory register for {session.activeSchool.schoolName}.
        </p>
      </header>

      <OpsWorkspace
        books={booksRes.rows}
        loans={loansRes.rows}
        vehicles={vehiclesRes.rows}
        routes={routesRes.rows}
        inventory={invRes.rows}
        canLibrary={hasAnyPerm(session, ['library.manage'])}
        canTransport={hasAnyPerm(session, ['transport.manage'])}
        canInventory={hasAnyPerm(session, ['inventory.manage'])}
      />
    </div>
  );
}
