import * as Icons from 'lucide-react';
import { NAV_PERMISSION_MANIFEST, type NavGroup } from '@school360/api-contracts/rbac';

const GROUP_LABELS: Record<NavGroup, string> = {
  overview: 'Overview',
  academics: 'Academics',
  people: 'People',
  administration: 'Administration',
  platform: 'Platform',
};

function NavIcon({ name }: { name: string }) {
  const Icon = (Icons as unknown as Record<string, Icons.LucideIcon | undefined>)[name] ?? Icons.Circle;
  return <Icon className="size-4 shrink-0" aria-hidden />;
}

/** Sidebar rendered from the central nav manifest (permission-filtered by `allowed`). */
export function Sidebar({ activeHref, allowAll }: { activeHref: string; allowAll?: boolean }) {
  const items = NAV_PERMISSION_MANIFEST.filter((i) => allowAll || i.requiredAnyPermissions.length === 0);
  const groups = Object.keys(GROUP_LABELS) as NavGroup[];
  return (
    <aside className="hidden w-64 shrink-0 flex-col bg-navy-950 p-4 text-slate-200 lg:flex">
      <div className="mb-6 flex items-center gap-2 px-2 text-white">
        <div className="grid size-9 place-items-center rounded-xl bg-brand-600 font-bold">S</div>
        <div className="leading-tight">
          <p className="text-sm font-semibold">MasterMade</p>
          <p className="text-xs text-slate-400">School360</p>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto" aria-label="Primary">
        {groups.map((g) => {
          const list = items.filter((i) => i.group === g);
          if (!list.length) return null;
          return (
            <div key={g}>
              <p className="mb-1 px-2 text-[11px] font-medium tracking-wider text-slate-500 uppercase">
                {GROUP_LABELS[g]}
              </p>
              <ul className="space-y-0.5">
                {list.map((i) => (
                  <li key={i.id}>
                    <a
                      href={i.href}
                      aria-current={i.href === activeHref ? 'page' : undefined}
                      className={`flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors ${
                        i.href === activeHref ? 'bg-navy-800 text-white' : 'hover:bg-navy-900'
                      }`}
                    >
                      <NavIcon name={i.icon} />
                      <span className="flex-1">{i.label}</span>
                      {!i.isImplementedInPhase1 && (
                        <span className="rounded bg-navy-800 px-1.5 text-[10px] text-slate-400">P{i.phase}</span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
