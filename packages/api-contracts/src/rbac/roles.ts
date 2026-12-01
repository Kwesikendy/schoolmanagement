export const PLATFORM_ROLE_KEYS = [
  'platform_super_admin',
  'platform_support',
  'platform_billing',
] as const;

export type PlatformRoleKey = (typeof PLATFORM_ROLE_KEYS)[number];

export const SCHOOL_ROLE_KEYS = [
  'school_owner',
  'school_admin',
  'principal_head',
  'bursar_accountant',
  'registrar_admissions',
  'teacher',
  'class_teacher',
  'librarian',
  'hostel_warden',
  'transport_officer',
  'parent_guardian',
  'student',
] as const;

export type SchoolRoleKey = (typeof SCHOOL_ROLE_KEYS)[number];

export const ROLE_KEYS = [...PLATFORM_ROLE_KEYS, ...SCHOOL_ROLE_KEYS] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export interface RoleMetadata {
  key: RoleKey;
  scope: 'platform' | 'school';
  name: string;
  description: string;
  defaultLandingPath: string;
}

export const ROLE_METADATA: Record<RoleKey, RoleMetadata> = {
  platform_super_admin: {
    key: 'platform_super_admin',
    scope: 'platform',
    name: 'Platform Super Admin',
    description: 'Full platform governance, tenant provisioning, billing, and platform audit.',
    defaultLandingPath: '/platform',
  },
  platform_support: {
    key: 'platform_support',
    scope: 'platform',
    name: 'Platform Support',
    description: 'Read-only tenant diagnostics, invitation recovery, and provider health checks.',
    defaultLandingPath: '/platform',
  },
  platform_billing: {
    key: 'platform_billing',
    scope: 'platform',
    name: 'Platform Billing',
    description: 'Subscription plans, school billing status, and settlement oversight.',
    defaultLandingPath: '/platform',
  },
  school_owner: {
    key: 'school_owner',
    scope: 'school',
    name: 'School Owner',
    description: 'Full tenant ownership, branding, role management, sensitive exports, and modules.',
    defaultLandingPath: '/dashboard',
  },
  school_admin: {
    key: 'school_admin',
    scope: 'school',
    name: 'School Administrator',
    description: 'Day-to-day ERP administration, users, academic setup, campuses, and integrations.',
    defaultLandingPath: '/dashboard',
  },
  principal_head: {
    key: 'principal_head',
    scope: 'school',
    name: 'Principal / Headmaster',
    description: 'Academic oversight, results approval, student lifecycle, and staff supervision.',
    defaultLandingPath: '/dashboard',
  },
  bursar_accountant: {
    key: 'bursar_accountant',
    scope: 'school',
    name: 'Bursar / Accountant',
    description: 'Fee structures, invoicing, payment collection, reconciliation, and financial reports.',
    defaultLandingPath: '/dashboard',
  },
  registrar_admissions: {
    key: 'registrar_admissions',
    scope: 'school',
    name: 'Registrar / Admissions',
    description: 'Admissions pipeline, student enrollment, transfers, records, and guardian linking.',
    defaultLandingPath: '/dashboard',
  },
  teacher: {
    key: 'teacher',
    scope: 'school',
    name: 'Teacher',
    description: 'Subject assessment entry and attendance marking for assigned classes/subjects.',
    defaultLandingPath: '/dashboard',
  },
  class_teacher: {
    key: 'class_teacher',
    scope: 'school',
    name: 'Class Teacher',
    description: 'Teacher capabilities plus homeroom attendance, remarks, and term report compilation.',
    defaultLandingPath: '/dashboard',
  },
  librarian: {
    key: 'librarian',
    scope: 'school',
    name: 'Librarian',
    description: 'Library catalog, book circulation, and overdue tracking.',
    defaultLandingPath: '/dashboard',
  },
  hostel_warden: {
    key: 'hostel_warden',
    scope: 'school',
    name: 'Hostel Warden',
    description: 'Boarding houses, bed allocation, exeats, and boarding attendance.',
    defaultLandingPath: '/dashboard',
  },
  transport_officer: {
    key: 'transport_officer',
    scope: 'school',
    name: 'Transport Officer',
    description: 'Bus routes, vehicle logs, and student pickup/drop-off manifests.',
    defaultLandingPath: '/dashboard',
  },
  parent_guardian: {
    key: 'parent_guardian',
    scope: 'school',
    name: 'Parent / Guardian',
    description: 'Scoped access to linked wards attendance, published results, fees, and alerts.',
    defaultLandingPath: '/dashboard',
  },
  student: {
    key: 'student',
    scope: 'school',
    name: 'Student',
    description: 'Scoped self-service access to own timetable, attendance, and published results.',
    defaultLandingPath: '/dashboard',
  },
};

export function isPlatformRole(roleKey: RoleKey): roleKey is PlatformRoleKey {
  return (PLATFORM_ROLE_KEYS as readonly string[]).includes(roleKey);
}
