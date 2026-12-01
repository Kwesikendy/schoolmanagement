'use client';

import { Printer } from 'lucide-react';

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print inline-flex items-center gap-2 rounded-xl bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
    >
      <Printer className="size-4" /> Print / Save PDF
    </button>
  );
}
