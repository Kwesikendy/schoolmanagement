import type { ReactNode } from 'react';
import { filterNavManifest } from '@school360/api-contracts/rbac';
import { AppShell } from '@/components/app-shell';
import { requireSession } from '@/lib/dev-session';
import { logoutAction, switchSchoolAction } from './actions';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const navItems = filterNavManifest(session.permissions, {
    includePlatform: Boolean(session.platformRoleKey),
    includeFuturePhases: false,
  });

  // Platform-only users (no active school) should only see platform-scoped nav items
  const scopedItems = session.activeSchool
    ? navItems
    : navItems.filter((item) => item.scope === 'platform');

  const roleLabel =
    session.activeSchool?.roleName ?? session.platformRoleName ?? 'Authenticated User';

  return (
    <AppShell
      items={scopedItems}
      userName={session.fullName}
      userEmail={session.email}
      roleLabel={roleLabel}
      activeSchool={session.activeSchool}
      memberships={session.memberships}
      onSwitchSchool={switchSchoolAction}
      onLogout={logoutAction}
    >
      {children}
    </AppShell>
  );
}
