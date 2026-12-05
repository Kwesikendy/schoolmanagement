export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading page">
      <div className="border-b border-slate-300/70 pb-4">
        <div className="h-7 w-56 rounded-lg bg-slate-300/60" />
        <div className="mt-2 h-4 w-80 max-w-full rounded bg-slate-300/50" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="neu-raised h-44 p-6 lg:col-span-2">
          <div className="h-4 w-40 rounded bg-slate-300/60" />
          <div className="mt-6 grid grid-cols-4 gap-4">
            <div className="h-12 rounded bg-slate-300/50" />
            <div className="h-12 rounded bg-slate-300/50" />
            <div className="h-12 rounded bg-slate-300/50" />
            <div className="h-12 rounded bg-slate-300/50" />
          </div>
        </div>
        <div className="neu-raised h-44 p-6">
          <div className="h-4 w-32 rounded bg-slate-300/60" />
          <div className="mt-4 space-y-3">
            <div className="h-4 w-full rounded bg-slate-300/50" />
            <div className="h-4 w-3/4 rounded bg-slate-300/50" />
          </div>
        </div>
      </div>
      <div className="neu-raised h-64 p-6">
        <div className="h-4 w-44 rounded bg-slate-300/60" />
        <div className="mt-5 space-y-3">
          <div className="h-8 w-full rounded bg-slate-300/40" />
          <div className="h-8 w-full rounded bg-slate-300/40" />
          <div className="h-8 w-full rounded bg-slate-300/40" />
        </div>
      </div>
    </div>
  );
}
