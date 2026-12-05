import type { PermissionKey } from './permissions';
import { hasAnyPermission } from './role-permissions';

export type NavGroup = 'overview' | 'academics' | 'people' | 'administration' | 'platform';

export interface NavManifestItem {
  id: string;
  label: string;
  href: string;
  icon: string;
  group: NavGroup;
  scope: 'school' | 'platform';
  requiredAnyPermissions: readonly PermissionKey[];
  phase: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  isImplementedInPhase1: boolean;
}

export const NAV_PERMISSION_MANIFEST: readonly NavManifestItem[] = [
  {
    id: 'dashboard',
    label: 'Overview',
    href: '/dashboard',
    icon: 'LayoutDashboard',
    group: 'overview',
    scope: 'school',
    requiredAnyPermissions: [],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'academics',
    label: 'Academics & Structure',
    href: '/academics',
    icon: 'GraduationCap',
    group: 'academics',
    scope: 'school',
    requiredAnyPermissions: ['academics.view', 'academics.setup.manage', 'campuses.view'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'attendance',
    label: 'Attendance',
    href: '/attendance',
    icon: 'ClipboardCheck',
    group: 'academics',
    scope: 'school',
    requiredAnyPermissions: ['attendance.view', 'attendance.mark'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'examinations',
    label: 'Exams & Reports',
    href: '/examinations',
    icon: 'Award',
    group: 'academics',
    scope: 'school',
    requiredAnyPermissions: ['results.view', 'results.enter', 'results.approve', 'results.publish'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'assignments',
    label: 'Assignments',
    href: '/assignments',
    icon: 'BookOpen',
    group: 'academics',
    scope: 'school',
    requiredAnyPermissions: ['academics.view', 'results.enter'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'timetable',
    label: 'Timetable',
    href: '/timetable',
    icon: 'Clock',
    group: 'academics',
    scope: 'school',
    requiredAnyPermissions: ['academics.view', 'academics.timetables.manage', 'academics.setup.manage'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'directory',
    label: 'Directory',
    href: '/directory',
    icon: 'Users',
    group: 'people',
    scope: 'school',
    requiredAnyPermissions: ['students.view', 'staff.view'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'admissions',
    label: 'Admissions',
    href: '/admissions',
    icon: 'UserPlus',
    group: 'people',
    scope: 'school',
    requiredAnyPermissions: ['admissions.view', 'admissions.manage', 'admissions.approve', 'students.manage'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'settings-school',
    label: 'School & Branding',
    href: '/settings/school',
    icon: 'Building2',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['school.settings.view', 'school.settings.manage'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'finance',
    label: 'Fees & Finance',
    href: '/finance',
    icon: 'Wallet',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['finance.view', 'finance.setup', 'finance.collect', 'finance.reconcile'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'communications',
    label: 'Communications',
    href: '/communications',
    icon: 'Megaphone',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['communications.send', 'academics.view', 'students.view'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'operations',
    label: 'Campus Ops',
    href: '/operations',
    icon: 'Boxes',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['library.manage', 'transport.manage', 'inventory.manage', 'school.settings.view'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'hr-payroll',
    label: 'HR & Payroll',
    href: '/hr-payroll',
    icon: 'Briefcase',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['staff.view', 'hr.leave.approve', 'payroll.view', 'payroll.run'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'reports',
    label: 'Analytics & Reports',
    href: '/reports',
    icon: 'BarChart3',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['analytics.view', 'reports.export', 'school.settings.view'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'settings-team',
    label: 'Team & Roles',
    href: '/settings/team',
    icon: 'ShieldCheck',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['users.view', 'users.invite', 'users.manage', 'roles.manage'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'settings-integrations',
    label: 'Integrations',
    href: '/settings/integrations',
    icon: 'Plug',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['integrations.view', 'integrations.manage'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'settings-audit',
    label: 'Audit Logs',
    href: '/settings/audit-logs',
    icon: 'ScrollText',
    group: 'administration',
    scope: 'school',
    requiredAnyPermissions: ['audit.view'],
    phase: 1,
    isImplementedInPhase1: true,
  },
  {
    id: 'platform-console',
    label: 'Platform Console',
    href: '/platform',
    icon: 'Globe',
    group: 'platform',
    scope: 'platform',
    requiredAnyPermissions: ['platform.schools.view', 'platform.schools.manage'],
    phase: 1,
    isImplementedInPhase1: true,
  },
];

export function filterNavManifest(
  permissions: readonly PermissionKey[],
  options: { includePlatform?: boolean; includeFuturePhases?: boolean } = {},
): NavManifestItem[] {
  return NAV_PERMISSION_MANIFEST.filter((item) => {
    if (!options.includeFuturePhases && !item.isImplementedInPhase1) return false;
    if (item.scope === 'platform' && !options.includePlatform) return false;
    if (item.requiredAnyPermissions.length === 0) return true;
    return hasAnyPermission(permissions, item.requiredAnyPermissions);
  });
}
