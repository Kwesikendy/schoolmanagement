'use client';

import { useActionState, useState } from 'react';
import { BookMarked, Bus, Package, Plus, RotateCcw } from 'lucide-react';
import { formatCurrencyGHS } from '@school360/shared';
import {
  addBookAction,
  addInventoryItemAction,
  addRouteAction,
  addVehicleAction,
  issueLoanAction,
  recordStockMovementAction,
  returnLoanAction,
  type OpsState,
} from './actions';

const empty: OpsState = {};

export function OpsWorkspace({
  books,
  loans,
  vehicles,
  routes,
  inventory,
  canLibrary,
  canTransport,
  canInventory,
}: {
  books: Array<{ id: string; isbn: string | null; title: string; author: string; category: string; total_copies: number; available_copies: number }>;
  loans: Array<{ id: string; book_title: string; borrower_name: string; due_date: string; status: string }>;
  vehicles: Array<{ id: string; registration_number: string; model: string; capacity: number; driver_name: string; driver_phone: string | null; status: string }>;
  routes: Array<{ id: string; route_name: string; stops_summary: string; term_fee: string; vehicle_reg: string | null }>;
  inventory: Array<{ id: string; sku: string; name: string; category: string; quantity_on_hand: number; reorder_level: number; unit_cost: string; location: string | null }>;
  canLibrary: boolean;
  canTransport: boolean;
  canInventory: boolean;
}) {
  const [tab, setTab] = useState<'library' | 'transport' | 'inventory'>('library');
  const [bookState, bookAction, bookPending] = useActionState(addBookAction, empty);
  const [loanState, loanAction, loanPending] = useActionState(issueLoanAction, empty);
  const [vehState, vehAction, vehPending] = useActionState(addVehicleAction, empty);
  const [routeState, routeAction, routePending] = useActionState(addRouteAction, empty);
  const [invState, invAction, invPending] = useActionState(addInventoryItemAction, empty);
  const [txState, txAction, txPending] = useActionState(recordStockMovementAction, empty);

  return (
    <div className="space-y-6">
      <div className="neu-track" role="tablist" aria-label="Campus operations modules">
        <button type="button" role="tab" aria-selected={tab === 'library'} onClick={() => setTab('library')} className={`neu-tab ${tab === 'library' ? 'neu-tab-active' : ''}`}>
          Library ({books.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'transport'} onClick={() => setTab('transport')} className={`neu-tab ${tab === 'transport' ? 'neu-tab-active' : ''}`}>
          Transport ({routes.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'inventory'} onClick={() => setTab('inventory')} className={`neu-tab ${tab === 'inventory' ? 'neu-tab-active' : ''}`}>
          Inventory &amp; Assets ({inventory.length})
        </button>
      </div>

      {tab === 'library' && (
        <div className="space-y-6">
          {canLibrary && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form action={bookAction} className="neu-raised space-y-3 p-6">
                <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                  <BookMarked className="size-4 text-brand-600" /> Add Book to Catalogue
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input name="title" required placeholder="Book title" className="field-input sm:col-span-2" />
                  <input name="author" required placeholder="Author" className="field-input" />
                  <input name="isbn" placeholder="ISBN (optional)" className="field-input" />
                  <input name="category" defaultValue="Textbooks" placeholder="Category" className="field-input" />
                  <input name="total_copies" type="number" min={1} defaultValue={5} required placeholder="Copies" className="field-input" />
                </div>
                {bookState.error && <p className="text-xs text-danger">{bookState.error}</p>}
                {bookState.ok && <p className="text-xs text-success">{bookState.message}</p>}
                <button type="submit" disabled={bookPending} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white">
                  <Plus className="size-3.5" /> {bookPending ? 'Saving...' : 'Add Book'}
                </button>
              </form>

              {books.length > 0 && (
                <form action={loanAction} className="neu-raised space-y-3 p-6">
                  <h2 className="text-base font-bold text-navy-950">Issue Book Loan</h2>
                  <div className="grid gap-3">
                    <select name="book_id" defaultValue={books[0]?.id} className="field-input">
                      {books.map((b) => (
                        <option key={b.id} value={b.id}>{b.title} ({b.available_copies}/{b.total_copies} avail)</option>
                      ))}
                    </select>
                    <input name="borrower_name" required placeholder="Student or Staff name" className="field-input" />
                    <input name="due_date" type="date" required defaultValue={new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10)} className="field-input" />
                  </div>
                  {loanState.error && <p className="text-xs text-danger">{loanState.error}</p>}
                  {loanState.ok && <p className="text-xs text-success">{loanState.message}</p>}
                  <button type="submit" disabled={loanPending} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white">
                    {loanPending ? 'Issuing...' : 'Issue Loan'}
                  </button>
                </form>
              )}
            </div>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-3 text-base font-bold text-navy-950">Active Book Loans ({loans.length})</h2>
            {loans.length === 0 ? (
              <p className="text-sm text-slate-600">No book loans recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-300/60 text-sm">
                {loans.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold text-navy-950">{l.book_title}</p>
                      <p className="text-xs text-slate-600">Borrower: {l.borrower_name} | Due {l.due_date}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs uppercase text-brand-600">{l.status}</span>
                      {canLibrary && l.status !== 'returned' && (
                        <form action={returnLoanAction}>
                          <input type="hidden" name="loan_id" value={l.id} />
                          <button type="submit" className="neu-pill inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-navy-950">
                            <RotateCcw className="size-3" /> Return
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

      {tab === 'transport' && (
        <div className="space-y-6">
          {canTransport && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form action={vehAction} className="neu-raised space-y-3 p-6">
                <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                  <Bus className="size-4 text-brand-600" /> Register School Vehicle
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input name="registration_number" required placeholder="Reg # (e.g. GR-4421-25)" className="field-input uppercase" />
                  <input name="model" required placeholder="Model (e.g. Toyota Coaster)" className="field-input" />
                  <input name="capacity" type="number" min={1} defaultValue={30} required placeholder="Seats" className="field-input" />
                  <input name="driver_name" required placeholder="Driver full name" className="field-input" />
                  <input name="driver_phone" placeholder="Driver phone (+233...)" className="field-input sm:col-span-2" />
                </div>
                {vehState.error && <p className="text-xs text-danger">{vehState.error}</p>}
                {vehState.ok && <p className="text-xs text-success">{vehState.message}</p>}
                <button type="submit" disabled={vehPending} className="rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white">
                  {vehPending ? 'Saving...' : 'Add Vehicle'}
                </button>
              </form>

              <form action={routeAction} className="neu-raised space-y-3 p-6">
                <h2 className="text-base font-bold text-navy-950">Create Transport Route</h2>
                <div className="grid gap-3">
                  <input name="route_name" required placeholder="e.g. East Legon - Airport Route" className="field-input" />
                  <input name="stops_summary" placeholder="Stops: Adjiringanor, Shiashie, Airport Residential" className="field-input" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select name="vehicle_id" defaultValue="" className="field-input">
                      <option value="">Assign vehicle (optional)</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>{v.registration_number} ({v.driver_name})</option>
                      ))}
                    </select>
                    <input name="term_fee" type="number" step="0.01" min={0} defaultValue={450} placeholder="Term Fee (GHS)" className="field-input" />
                  </div>
                </div>
                {routeState.error && <p className="text-xs text-danger">{routeState.error}</p>}
                {routeState.ok && <p className="text-xs text-success">{routeState.message}</p>}
                <button type="submit" disabled={routePending} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white">
                  {routePending ? 'Saving...' : 'Add Route'}
                </button>
              </form>
            </div>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-3 text-base font-bold text-navy-950">Transport Routes ({routes.length}) &amp; Fleet ({vehicles.length})</h2>
            {routes.length === 0 ? (
              <p className="text-sm text-slate-600">No transport routes configured yet.</p>
            ) : (
              <div className="divide-y divide-slate-300/60 text-sm">
                {routes.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold text-navy-950">{r.route_name}</p>
                      <p className="text-xs text-slate-600">{r.stops_summary || 'No stops listed'} | Bus: {r.vehicle_reg ?? 'Unassigned'}</p>
                    </div>
                    <span className="font-mono font-semibold text-navy-950">{formatCurrencyGHS(Number(r.term_fee))} / term</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-6">
          {canInventory && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form action={invAction} className="neu-raised space-y-3 p-6">
                <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                  <Package className="size-4 text-brand-600" /> Add Asset / Stock Item
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input name="sku" required placeholder="SKU (e.g. LAB-MIC-01)" className="field-input uppercase" />
                  <input name="name" required placeholder="Item name" className="field-input" />
                  <input name="category" defaultValue="Equipment" placeholder="Category" className="field-input" />
                  <input name="location" placeholder="Storage room / Lab" className="field-input" />
                  <input name="quantity_on_hand" type="number" min={0} defaultValue={10} className="field-input" />
                  <input name="unit_cost" type="number" step="0.01" min={0} defaultValue={0} placeholder="Unit Cost (GHS)" className="field-input" />
                </div>
                {invState.error && <p className="text-xs text-danger">{invState.error}</p>}
                {invState.ok && <p className="text-xs text-success">{invState.message}</p>}
                <button type="submit" disabled={invPending} className="rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white">
                  {invPending ? 'Saving...' : 'Add Item'}
                </button>
              </form>

              {inventory.length > 0 && (
                <form action={txAction} className="neu-raised space-y-3 p-6">
                  <h2 className="text-base font-bold text-navy-950">Record Stock Purchase or Issuance</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select name="item_id" defaultValue={inventory[0]?.id} className="field-input sm:col-span-2">
                      {inventory.map((it) => (
                        <option key={it.id} value={it.id}>{it.sku} - {it.name} (Qty: {it.quantity_on_hand})</option>
                      ))}
                    </select>
                    <select name="tx_type" defaultValue="purchase" className="field-input">
                      <option value="purchase">Stock In (Purchase)</option>
                      <option value="issue">Stock Out (Issue)</option>
                      <option value="return">Stock In (Return)</option>
                    </select>
                    <input name="quantity" type="number" min={1} defaultValue={1} required className="field-input" />
                    <input name="notes" placeholder="Reference / department issued to" className="field-input sm:col-span-2" />
                  </div>
                  {txState.error && <p className="text-xs text-danger">{txState.error}</p>}
                  {txState.ok && <p className="text-xs text-success">{txState.message}</p>}
                  <button type="submit" disabled={txPending} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white">
                    {txPending ? 'Updating...' : 'Record Movement'}
                  </button>
                </form>
              )}
            </div>
          )}

          <section className="neu-raised p-6">
            <h2 className="mb-3 text-base font-bold text-navy-950">Stock &amp; Asset Register ({inventory.length})</h2>
            {inventory.length === 0 ? (
              <p className="text-sm text-slate-600">No inventory items recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-300/70 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 font-semibold">SKU</th>
                      <th className="py-2 font-semibold">Item</th>
                      <th className="py-2 font-semibold">Category</th>
                      <th className="py-2 text-right font-semibold">On Hand</th>
                      <th className="py-2 text-right font-semibold">Unit Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/50">
                    {inventory.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2.5 font-mono text-xs text-slate-600">{it.sku}</td>
                        <td className="py-2.5 font-medium text-navy-950">{it.name}</td>
                        <td className="py-2.5 text-slate-600">{it.category}</td>
                        <td className={`py-2.5 text-right font-mono font-semibold ${it.quantity_on_hand <= it.reorder_level ? 'text-danger' : 'text-navy-950'}`}>
                          {it.quantity_on_hand}
                        </td>
                        <td className="py-2.5 text-right font-mono">{formatCurrencyGHS(Number(it.unit_cost))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
