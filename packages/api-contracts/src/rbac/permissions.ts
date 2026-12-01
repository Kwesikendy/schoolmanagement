export const ALL_PERMISSIONS = [
  // Platform (Phase 1)
  'platform.schools.view',
  'platform.schools.manage',
  'platform.billing.manage',
  'platform.audit.view',

  // School & Campuses (Phase 1)
  'school.settings.view',
  'school.settings.manage',
  'campuses.view',
  'campuses.manage',

  // Academics & Setup (Phase 1 + Phase 3)
  'academics.view',
  'academics.setup.manage',
  'academics.timetables.manage',

  // Users, Memberships, Roles & Invitations (Phase 1)
  'users.view',
  'users.invite',
  'users.manage',
  'users.suspend',
  'roles.manage',

  // Admissions & Students (Phase 1 Directory + Phase 2 SIS)
  'admissions.view',
  'admissions.manage',
  'admissions.approve',
  'students.view',
  'students.manage',

  // Staff & HR/Payroll (Phase 1 Directory + Phase 6 HR)
  'staff.view',
  'staff.manage',
  'hr.leave.approve',
  'payroll.view',
  'payroll.run',

  // Attendance & Results (Phase 3)
  'attendance.view',
  'attendance.mark',
  'results.view',
  'results.enter',
  'results.approve',
  'results.publish',

  // Finance & Payments (Phase 1 Provider Readiness + Phase 4)
  'finance.view',
  'finance.setup',
  'finance.collect',
  'finance.reconcile',
  'finance.expenses.manage',

  // Communications & Portals (Phase 5)
  'communications.send',
  'communications.templates.manage',
  'portal.parent.access',
  'portal.student.access',

  // Campus Operations (Phase 7)
  'library.manage',
  'hostel.manage',
  'transport.manage',
  'inventory.manage',

  // Integrations, Audit, Storage, Analytics, Privacy (Phase 1 + Phase 8)
  'integrations.view',
  'integrations.manage',
  'audit.view',
  'storage.signed_url.issue',
  'analytics.view',
  'reports.export',
  'privacy.sar.manage',
  'automations.manage',
] as const;

export type PermissionKey = (typeof ALL_PERMISSIONS)[number];

export interface PermissionDefinition {
  key: PermissionKey;
  domain:
    | 'platform'
    | 'school'
    | 'academics'
    | 'users'
    | 'students'
    | 'staff'
    | 'results'
    | 'finance'
    | 'communications'
    | 'operations'
    | 'integrations'
    | 'audit'
    | 'storage'
    | 'privacy';
  scope: 'platform' | 'school' | 'both';
  phase: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  description: string;
}

export const PERMISSION_CATALOG: Record<PermissionKey, PermissionDefinition> = {
  'platform.schools.view': {
    key: 'platform.schools.view',
    domain: 'platform',
    scope: 'platform',
    phase: 1,
    description: 'View all tenant schools and platform metrics.',
  },
  'platform.schools.manage': {
    key: 'platform.schools.manage',
    domain: 'platform',
    scope: 'platform',
    phase: 1,
    description: 'Provision, suspend, or configure tenant schools.',
  },
  'platform.billing.manage': {
    key: 'platform.billing.manage',
    domain: 'platform',
    scope: 'platform',
    phase: 1,
    description: 'Manage subscription plans and school billing statuses.',
  },
  'platform.audit.view': {
    key: 'platform.audit.view',
    domain: 'platform',
    scope: 'platform',
    phase: 1,
    description: 'View platform-wide security and administrative audit logs.',
  },
  'school.settings.view': {
    key: 'school.settings.view',
    domain: 'school',
    scope: 'school',
    phase: 1,
    description: 'View school profile, localization, and branding settings.',
  },
  'school.settings.manage': {
    key: 'school.settings.manage',
    domain: 'school',
    scope: 'school',
    phase: 1,
    description: 'Update school profile, localization, and branding settings.',
  },
  'campuses.view': {
    key: 'campuses.view',
    domain: 'school',
    scope: 'school',
    phase: 1,
    description: 'View school campuses and branches.',
  },
  'campuses.manage': {
    key: 'campuses.manage',
    domain: 'school',
    scope: 'school',
    phase: 1,
    description: 'Create, update, and archive school campuses.',
  },
  'academics.view': {
    key: 'academics.view',
    domain: 'academics',
    scope: 'school',
    phase: 1,
    description: 'View academic years, terms, departments, and classes.',
  },
  'academics.setup.manage': {
    key: 'academics.setup.manage',
    domain: 'academics',
    scope: 'school',
    phase: 1,
    description: 'Manage academic years, terms, departments, classes, and subjects.',
  },
  'academics.timetables.manage': {
    key: 'academics.timetables.manage',
    domain: 'academics',
    scope: 'school',
    phase: 3,
    description: 'Create and manage class and teacher timetables.',
  },
  'users.view': {
    key: 'users.view',
    domain: 'users',
    scope: 'school',
    phase: 1,
    description: 'View school members and pending invitations.',
  },
  'users.invite': {
    key: 'users.invite',
    domain: 'users',
    scope: 'school',
    phase: 1,
    description: 'Send, resend, and revoke onboarding invitations.',
  },
  'users.manage': {
    key: 'users.manage',
    domain: 'users',
    scope: 'school',
    phase: 1,
    description: 'Manage user memberships and campus assignments.',
  },
  'users.suspend': {
    key: 'users.suspend',
    domain: 'users',
    scope: 'school',
    phase: 1,
    description: 'Suspend, reactivate, or deactivate school memberships.',
  },
  'roles.manage': {
    key: 'roles.manage',
    domain: 'users',
    scope: 'school',
    phase: 1,
    description: 'Assign roles and inspect role permission mappings.',
  },
  'admissions.view': {
    key: 'admissions.view',
    domain: 'students',
    scope: 'school',
    phase: 2,
    description: 'View admission cycles and applicant records.',
  },
  'admissions.manage': {
    key: 'admissions.manage',
    domain: 'students',
    scope: 'school',
    phase: 2,
    description: 'Create and edit admission cycles and applications.',
  },
  'admissions.approve': {
    key: 'admissions.approve',
    domain: 'students',
    scope: 'school',
    phase: 2,
    description: 'Approve admissions offers and enroll admitted applicants.',
  },
  'students.view': {
    key: 'students.view',
    domain: 'students',
    scope: 'school',
    phase: 1,
    description: 'View student directory and enrollment profiles.',
  },
  'students.manage': {
    key: 'students.manage',
    domain: 'students',
    scope: 'school',
    phase: 1,
    description: 'Create, update, promote, and transfer student records.',
  },
  'staff.view': {
    key: 'staff.view',
    domain: 'staff',
    scope: 'school',
    phase: 1,
    description: 'View staff directory profiles.',
  },
  'staff.manage': {
    key: 'staff.manage',
    domain: 'staff',
    scope: 'school',
    phase: 1,
    description: 'Create and update staff records and employment status.',
  },
  'hr.leave.approve': {
    key: 'hr.leave.approve',
    domain: 'staff',
    scope: 'school',
    phase: 6,
    description: 'Approve or reject staff leave requests.',
  },
  'payroll.view': {
    key: 'payroll.view',
    domain: 'staff',
    scope: 'school',
    phase: 6,
    description: 'View payroll runs, contracts, and statutory deductions.',
  },
  'payroll.run': {
    key: 'payroll.run',
    domain: 'staff',
    scope: 'school',
    phase: 6,
    description: 'Compute, approve, and finalize payroll runs.',
  },
  'attendance.view': {
    key: 'attendance.view',
    domain: 'academics',
    scope: 'school',
    phase: 3,
    description: 'View student attendance sessions and records.',
  },
  'attendance.mark': {
    key: 'attendance.mark',
    domain: 'academics',
    scope: 'school',
    phase: 3,
    description: 'Record and finalize student attendance.',
  },
  'results.view': {
    key: 'results.view',
    domain: 'results',
    scope: 'school',
    phase: 3,
    description: 'View assessments, scores, and term results.',
  },
  'results.enter': {
    key: 'results.enter',
    domain: 'results',
    scope: 'school',
    phase: 3,
    description: 'Enter SBA and exam scores for assigned subjects.',
  },
  'results.approve': {
    key: 'results.approve',
    domain: 'results',
    scope: 'school',
    phase: 3,
    description: 'Review and approve compiled term results.',
  },
  'results.publish': {
    key: 'results.publish',
    domain: 'results',
    scope: 'school',
    phase: 3,
    description: 'Publish approved term results to guardians and students.',
  },
  'finance.view': {
    key: 'finance.view',
    domain: 'finance',
    scope: 'school',
    phase: 4,
    description: 'View fee structures, invoices, receipts, and financial summaries.',
  },
  'finance.setup': {
    key: 'finance.setup',
    domain: 'finance',
    scope: 'school',
    phase: 4,
    description: 'Configure fee categories, fee structures, and ledger accounts.',
  },
  'finance.collect': {
    key: 'finance.collect',
    domain: 'finance',
    scope: 'school',
    phase: 4,
    description: 'Initiate fee payments and record fee collections.',
  },
  'finance.reconcile': {
    key: 'finance.reconcile',
    domain: 'finance',
    scope: 'school',
    phase: 4,
    description: 'Verify manual payments, reconcile settlements, and manage journal entries.',
  },
  'finance.expenses.manage': {
    key: 'finance.expenses.manage',
    domain: 'finance',
    scope: 'school',
    phase: 4,
    description: 'Record and approve school expenses.',
  },
  'communications.send': {
    key: 'communications.send',
    domain: 'communications',
    scope: 'school',
    phase: 5,
    description: 'Send announcements and multi-channel notifications.',
  },
  'communications.templates.manage': {
    key: 'communications.templates.manage',
    domain: 'communications',
    scope: 'school',
    phase: 5,
    description: 'Manage notification templates across email, SMS, and WhatsApp.',
  },
  'portal.parent.access': {
    key: 'portal.parent.access',
    domain: 'communications',
    scope: 'school',
    phase: 5,
    description: 'Access guardian portal views for linked wards.',
  },
  'portal.student.access': {
    key: 'portal.student.access',
    domain: 'communications',
    scope: 'school',
    phase: 5,
    description: 'Access student self-service portal views.',
  },
  'library.manage': {
    key: 'library.manage',
    domain: 'operations',
    scope: 'school',
    phase: 7,
    description: 'Manage library catalog, loans, and returns.',
  },
  'hostel.manage': {
    key: 'hostel.manage',
    domain: 'operations',
    scope: 'school',
    phase: 7,
    description: 'Manage boarding houses, bed allocations, and exeats.',
  },
  'transport.manage': {
    key: 'transport.manage',
    domain: 'operations',
    scope: 'school',
    phase: 7,
    description: 'Manage school bus routes, vehicles, and trip manifests.',
  },
  'inventory.manage': {
    key: 'inventory.manage',
    domain: 'operations',
    scope: 'school',
    phase: 7,
    description: 'Manage school inventory items and stock movements.',
  },
  'integrations.view': {
    key: 'integrations.view',
    domain: 'integrations',
    scope: 'school',
    phase: 1,
    description: 'View payment and notification provider configuration readiness.',
  },
  'integrations.manage': {
    key: 'integrations.manage',
    domain: 'integrations',
    scope: 'school',
    phase: 1,
    description: 'Configure payment/notification providers and run health checks.',
  },
  'audit.view': {
    key: 'audit.view',
    domain: 'audit',
    scope: 'both',
    phase: 1,
    description: 'View immutable school audit log events.',
  },
  'storage.signed_url.issue': {
    key: 'storage.signed_url.issue',
    domain: 'storage',
    scope: 'school',
    phase: 1,
    description: 'Request short-lived signed upload and download URLs.',
  },
  'analytics.view': {
    key: 'analytics.view',
    domain: 'privacy',
    scope: 'school',
    phase: 8,
    description: 'View executive analytics and early-warning risk dashboards.',
  },
  'reports.export': {
    key: 'reports.export',
    domain: 'privacy',
    scope: 'school',
    phase: 8,
    description: 'Generate compliance and operational exports (EMIS, financial, audit).',
  },
  'privacy.sar.manage': {
    key: 'privacy.sar.manage',
    domain: 'privacy',
    scope: 'both',
    phase: 8,
    description: 'Manage Ghana Act 843 Subject Access Requests and retention policies.',
  },
  'automations.manage': {
    key: 'automations.manage',
    domain: 'privacy',
    scope: 'school',
    phase: 8,
    description: 'Configure school workflow automations.',
  },
};
