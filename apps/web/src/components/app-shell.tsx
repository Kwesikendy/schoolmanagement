'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as Icons from 'lucide-react';
import type { NavGroup, NavManifestItem } from '@school360/api-contracts/rbac';
import type { SchoolMembershipSummary } from '@/lib/dev-session';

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

interface AppShellProps {
  items: NavManifestItem[];
  userName: string;
  userEmail: string;
  roleLabel: string;
  activeSchool: SchoolMembershipSummary | null;
  memberships: SchoolMembershipSummary[];
  onSwitchSchool: (formData: FormData) => Promise<void>;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}

export function AppShell({
  items,
  userName,
  userEmail,
  roleLabel,
  activeSchool,
  memberships,
  onSwitchSchool,
  onLogout,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const groups = Object.keys(GROUP_LABELS) as NavGroup[];
  const accentColor = activeSchool?.brandPrimaryHex ?? '#2554d8';

  const navContent = (
    <div className="flex h-full flex-col bg-navy-950 p-4 text-slate-200">
      <div className="mb-6 flex items-center gap-2.5 px-2 text-white">
        <div
          className="grid size-9 shrink-0 place-items-center rounded-xl font-bold text-white shadow-sm"
          style={{ backgroundColor: accentColor }}
        >
          {activeSchool ? activeSchool.schoolName.charAt(0).toUpperCase() : 'M'}
        </div>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-semibold">
            {activeSchool ? activeSchool.schoolName : 'MasterMade Enterprise'}
          </p>
          <p className="truncate text-[11px] text-slate-400">School360 Platform</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto" aria-label="Primary">
        {groups.map((g) => {
          const list = items.filter((i) => i.group === g);
          if (!list.length) return null;
          return (
            <div key={g}>
              <p className="mb-1.5 px-2 text-[11px] font-medium tracking-wider text-slate-500 uppercase">
                {GROUP_LABELS[g]}
              </p>
              <ul className="space-y-0.5">
                {list.map((i) => {
                  const isActive = pathname === i.href || pathname.startsWith(`${i.href}/`);
                  return (
                    <li key={i.id}>
                      <Link
                        href={i.href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                          isActive
                            ? 'bg-navy-800 font-medium text-white shadow-xs'
                            : 'text-slate-300 hover:bg-navy-900 hover:text-white'
                        }`}
                      >
                        <NavIcon name={i.icon} />
                        <span className="flex-1 truncate">{i.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="mt-4 border-t border-slate-800 pt-3">
        <Link
          href="/system"
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 transition-colors hover:bg-navy-900 hover:text-slate-200"
        >
          <Icons.Database className="size-3.5" />
          <span>DB &amp; RLS Diagnostics</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-surface">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{navContent}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0 shadow-xl">{navContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-navy-950/40 backdrop-blur-[1px]"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-card/90 px-4 backdrop-blur-sm lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="soft-btn grid size-9 place-items-center text-navy-900 lg:hidden"
            >
              <Icons.Menu className="size-4" />
            </button>

            {memberships.length > 1 && activeSchool ? (
              <form action={onSwitchSchool} className="flex items-center gap-2">
                <Icons.Building2 className="size-4 text-slate-500" />
                <select
                  name="school_id"
                  defaultValue={activeSchool.schoolId}
                  onChange={(e) => e.currentTarget.form?.requestSubmit()}
                  aria-label="Switch active school"
                  className="soft-inset rounded-lg px-3 py-1.5 text-xs font-medium text-navy-900 outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {memberships.map((m) => (
                    <option key={m.schoolId} value={m.schoolId}>
                      {m.schoolName} ({m.roleName})
                    </option>
                  ))}
                </select>
              </form>
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Icons.ShieldCheck className="size-4 text-brand-600" />
                <span className="font-medium text-navy-900">
                  {activeSchool ? activeSchool.schoolName : 'Master Made Platform'}
                </span>
                <span className="hidden rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-medium text-brand-600 sm:inline">
                  {roleLabel}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-medium text-warning md:inline">
              Temp Local Dev Auth
            </span>
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-xs font-semibold text-navy-900">{userName}</p>
              <p className="text-[11px] text-slate-500">{userEmail}</p>
            </div>
            <form action={onLogout}>
              <button
                type="submit"
                className="soft-btn flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-navy-900"
              >
                <Icons.LogOut className="size-3.5" />
                <span>Sign out</span>
              </button>
            </form>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
