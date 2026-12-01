-- ==============================================================================
-- 0008_seed_system_rbac.sql
-- Idempotent seed of Master Made Enterprise Ltd (platform_organizations),
-- all 15 system roles (3 platform + 12 school), all 53 canonical permissions,
-- and all 207 role_permissions mappings matching @school360/api-contracts 1:1.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Platform Organization: Master Made Enterprise Ltd
-- ------------------------------------------------------------------------------
INSERT INTO public.platform_organizations (
  id,
  code,
  name,
  legal_name,
  country_code,
  default_currency
)
VALUES (
  '00000000-0000-4000-8000-000000000001'::uuid,
  'MASTER_MADE',
  'Master Made Enterprise Ltd',
  'Master Made Enterprise Ltd',
  'GH',
  'GHS'
)
ON CONFLICT (code) WHERE deleted_at IS NULL DO UPDATE
SET
  name = EXCLUDED.name,
  legal_name = EXCLUDED.legal_name,
  country_code = EXCLUDED.country_code,
  default_currency = EXCLUDED.default_currency,
  updated_at = now();

-- ------------------------------------------------------------------------------
-- 2. System Roles (15 total: 3 platform + 12 school)
-- Matches packages/api-contracts/src/rbac/roles.ts 1:1.
-- ------------------------------------------------------------------------------
INSERT INTO public.roles (id, scope, school_id, key, name, description, is_system)
VALUES
  ('00000000-0000-4000-8000-000000000101'::uuid, 'platform', NULL, 'platform_super_admin',  'Platform Super Admin',   'Full platform governance, tenant provisioning, billing, and platform audit.', true),
  ('00000000-0000-4000-8000-000000000102'::uuid, 'platform', NULL, 'platform_support',      'Platform Support',       'Read-only tenant diagnostics, invitation recovery, and provider health checks.', true),
  ('00000000-0000-4000-8000-000000000103'::uuid, 'platform', NULL, 'platform_billing',      'Platform Billing',       'Subscription plans, school billing status, and settlement oversight.', true),
  ('00000000-0000-4000-8000-000000000104'::uuid, 'school',   NULL, 'school_owner',          'School Owner',           'Full tenant ownership, branding, role management, sensitive exports, and modules.', true),
  ('00000000-0000-4000-8000-000000000105'::uuid, 'school',   NULL, 'school_admin',          'School Administrator',   'Day-to-day ERP administration, users, academic setup, campuses, and integrations.', true),
  ('00000000-0000-4000-8000-000000000106'::uuid, 'school',   NULL, 'principal_head',        'Principal / Headmaster', 'Academic oversight, results approval, student lifecycle, and staff supervision.', true),
  ('00000000-0000-4000-8000-000000000107'::uuid, 'school',   NULL, 'bursar_accountant',     'Bursar / Accountant',    'Fee structures, invoicing, payment collection, reconciliation, and financial reports.', true),
  ('00000000-0000-4000-8000-000000000108'::uuid, 'school',   NULL, 'registrar_admissions',  'Registrar / Admissions', 'Admissions pipeline, student enrollment, transfers, records, and guardian linking.', true),
  ('00000000-0000-4000-8000-000000000109'::uuid, 'school',   NULL, 'teacher',               'Teacher',                'Subject assessment entry and attendance marking for assigned classes/subjects.', true),
  ('00000000-0000-4000-8000-000000000110'::uuid, 'school',   NULL, 'class_teacher',         'Class Teacher',          'Teacher capabilities plus homeroom attendance, remarks, and term report compilation.', true),
  ('00000000-0000-4000-8000-000000000111'::uuid, 'school',   NULL, 'librarian',             'Librarian',              'Library catalog, book circulation, and overdue tracking.', true),
  ('00000000-0000-4000-8000-000000000112'::uuid, 'school',   NULL, 'hostel_warden',         'Hostel Warden',          'Boarding houses, bed allocation, exeats, and boarding attendance.', true),
  ('00000000-0000-4000-8000-000000000113'::uuid, 'school',   NULL, 'transport_officer',     'Transport Officer',      'Bus routes, vehicle logs, and student pickup/drop-off manifests.', true),
  ('00000000-0000-4000-8000-000000000114'::uuid, 'school',   NULL, 'parent_guardian',       'Parent / Guardian',      'Scoped access to linked wards attendance, published results, fees, and alerts.', true),
  ('00000000-0000-4000-8000-000000000115'::uuid, 'school',   NULL, 'student',               'Student',                'Scoped self-service access to own timetable, attendance, and published results.', true)
ON CONFLICT (scope, (COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid)), key)
WHERE deleted_at IS NULL
DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_system = true,
  updated_at = now();

-- ------------------------------------------------------------------------------
-- 3. Canonical Permissions (53 total)
-- Matches packages/api-contracts/src/rbac/permissions.ts 1:1.
-- ------------------------------------------------------------------------------
INSERT INTO public.permissions (id, key, domain, scope, description)
VALUES
  ('00000000-0000-4000-8000-000000001001'::uuid, 'platform.schools.view',             'platform',       'platform', 'View all tenant schools and platform metrics.'),
  ('00000000-0000-4000-8000-000000001002'::uuid, 'platform.schools.manage',           'platform',       'platform', 'Provision, suspend, or configure tenant schools.'),
  ('00000000-0000-4000-8000-000000001003'::uuid, 'platform.billing.manage',           'platform',       'platform', 'Manage subscription plans and school billing statuses.'),
  ('00000000-0000-4000-8000-000000001004'::uuid, 'platform.audit.view',               'platform',       'platform', 'View platform-wide security and administrative audit logs.'),
  ('00000000-0000-4000-8000-000000001005'::uuid, 'school.settings.view',              'school',         'school',   'View school profile, localization, and branding settings.'),
  ('00000000-0000-4000-8000-000000001006'::uuid, 'school.settings.manage',            'school',         'school',   'Update school profile, localization, and branding settings.'),
  ('00000000-0000-4000-8000-000000001007'::uuid, 'campuses.view',                     'school',         'school',   'View school campuses and branches.'),
  ('00000000-0000-4000-8000-000000001008'::uuid, 'campuses.manage',                   'school',         'school',   'Create, update, and archive school campuses.'),
  ('00000000-0000-4000-8000-000000001009'::uuid, 'academics.view',                    'academics',      'school',   'View academic years, terms, departments, and classes.'),
  ('00000000-0000-4000-8000-000000001010'::uuid, 'academics.setup.manage',            'academics',      'school',   'Manage academic years, terms, departments, classes, and subjects.'),
  ('00000000-0000-4000-8000-000000001011'::uuid, 'academics.timetables.manage',       'academics',      'school',   'Create and manage class and teacher timetables.'),
  ('00000000-0000-4000-8000-000000001012'::uuid, 'users.view',                        'users',          'school',   'View school members and pending invitations.'),
  ('00000000-0000-4000-8000-000000001013'::uuid, 'users.invite',                      'users',          'school',   'Send, resend, and revoke onboarding invitations.'),
  ('00000000-0000-4000-8000-000000001014'::uuid, 'users.manage',                      'users',          'school',   'Manage user memberships and campus assignments.'),
  ('00000000-0000-4000-8000-000000001015'::uuid, 'users.suspend',                     'users',          'school',   'Suspend, reactivate, or deactivate school memberships.'),
  ('00000000-0000-4000-8000-000000001016'::uuid, 'roles.manage',                      'users',          'school',   'Assign roles and inspect role permission mappings.'),
  ('00000000-0000-4000-8000-000000001017'::uuid, 'admissions.view',                   'students',       'school',   'View admission cycles and applicant records.'),
  ('00000000-0000-4000-8000-000000001018'::uuid, 'admissions.manage',                 'students',       'school',   'Create and edit admission cycles and applications.'),
  ('00000000-0000-4000-8000-000000001019'::uuid, 'admissions.approve',                'students',       'school',   'Approve admissions offers and enroll admitted applicants.'),
  ('00000000-0000-4000-8000-000000001020'::uuid, 'students.view',                     'students',       'school',   'View student directory and enrollment profiles.'),
  ('00000000-0000-4000-8000-000000001021'::uuid, 'students.manage',                   'students',       'school',   'Create, update, promote, and transfer student records.'),
  ('00000000-0000-4000-8000-000000001022'::uuid, 'staff.view',                        'staff',          'school',   'View staff directory profiles.'),
  ('00000000-0000-4000-8000-000000001023'::uuid, 'staff.manage',                      'staff',          'school',   'Create and update staff records and employment status.'),
  ('00000000-0000-4000-8000-000000001024'::uuid, 'hr.leave.approve',                  'staff',          'school',   'Approve or reject staff leave requests.'),
  ('00000000-0000-4000-8000-000000001025'::uuid, 'payroll.view',                      'staff',          'school',   'View payroll runs, contracts, and statutory deductions.'),
  ('00000000-0000-4000-8000-000000001026'::uuid, 'payroll.run',                       'staff',          'school',   'Compute, approve, and finalize payroll runs.'),
  ('00000000-0000-4000-8000-000000001027'::uuid, 'attendance.view',                   'academics',      'school',   'View student attendance sessions and records.'),
  ('00000000-0000-4000-8000-000000001028'::uuid, 'attendance.mark',                   'academics',      'school',   'Record and finalize student attendance.'),
  ('00000000-0000-4000-8000-000000001029'::uuid, 'results.view',                      'results',        'school',   'View assessments, scores, and term results.'),
  ('00000000-0000-4000-8000-000000001030'::uuid, 'results.enter',                     'results',        'school',   'Enter SBA and exam scores for assigned subjects.'),
  ('00000000-0000-4000-8000-000000001031'::uuid, 'results.approve',                   'results',        'school',   'Review and approve compiled term results.'),
  ('00000000-0000-4000-8000-000000001032'::uuid, 'results.publish',                   'results',        'school',   'Publish approved term results to guardians and students.'),
  ('00000000-0000-4000-8000-000000001033'::uuid, 'finance.view',                      'finance',        'school',   'View fee structures, invoices, receipts, and financial summaries.'),
  ('00000000-0000-4000-8000-000000001034'::uuid, 'finance.setup',                     'finance',        'school',   'Configure fee categories, fee structures, and ledger accounts.'),
  ('00000000-0000-4000-8000-000000001035'::uuid, 'finance.collect',                   'finance',        'school',   'Initiate fee payments and record fee collections.'),
  ('00000000-0000-4000-8000-000000001036'::uuid, 'finance.reconcile',                 'finance',        'school',   'Verify manual payments, reconcile settlements, and manage journal entries.'),
  ('00000000-0000-4000-8000-000000001037'::uuid, 'finance.expenses.manage',           'finance',        'school',   'Record and approve school expenses.'),
  ('00000000-0000-4000-8000-000000001038'::uuid, 'communications.send',               'communications', 'school',   'Send announcements and multi-channel notifications.'),
  ('00000000-0000-4000-8000-000000001039'::uuid, 'communications.templates.manage',   'communications', 'school',   'Manage notification templates across email, SMS, and WhatsApp.'),
  ('00000000-0000-4000-8000-000000001040'::uuid, 'portal.parent.access',              'communications', 'school',   'Access guardian portal views for linked wards.'),
  ('00000000-0000-4000-8000-000000001041'::uuid, 'portal.student.access',             'communications', 'school',   'Access student self-service portal views.'),
  ('00000000-0000-4000-8000-000000001042'::uuid, 'library.manage',                    'operations',     'school',   'Manage library catalog, loans, and returns.'),
  ('00000000-0000-4000-8000-000000001043'::uuid, 'hostel.manage',                     'operations',     'school',   'Manage boarding houses, bed allocations, and exeats.'),
  ('00000000-0000-4000-8000-000000001044'::uuid, 'transport.manage',                  'operations',     'school',   'Manage school bus routes, vehicles, and trip manifests.'),
  ('00000000-0000-4000-8000-000000001045'::uuid, 'inventory.manage',                  'operations',     'school',   'Manage school inventory items and stock movements.'),
  ('00000000-0000-4000-8000-000000001046'::uuid, 'integrations.view',                 'integrations',   'school',   'View payment and notification provider configuration readiness.'),
  ('00000000-0000-4000-8000-000000001047'::uuid, 'integrations.manage',               'integrations',   'school',   'Configure payment/notification providers and run health checks.'),
  ('00000000-0000-4000-8000-000000001048'::uuid, 'audit.view',                        'audit',          'both',     'View immutable school audit log events.'),
  ('00000000-0000-4000-8000-000000001049'::uuid, 'storage.signed_url.issue',          'storage',        'school',   'Request short-lived signed upload and download URLs.'),
  ('00000000-0000-4000-8000-000000001050'::uuid, 'analytics.view',                    'privacy',        'school',   'View executive analytics and early-warning risk dashboards.'),
  ('00000000-0000-4000-8000-000000001051'::uuid, 'reports.export',                    'privacy',        'school',   'Generate compliance and operational exports (EMIS, financial, audit).'),
  ('00000000-0000-4000-8000-000000001052'::uuid, 'privacy.sar.manage',                'privacy',        'both',     'Manage Ghana Act 843 Subject Access Requests and retention policies.'),
  ('00000000-0000-4000-8000-000000001053'::uuid, 'automations.manage',                'privacy',        'school',   'Configure school workflow automations.')
ON CONFLICT (key) DO UPDATE
SET
  domain = EXCLUDED.domain,
  scope = EXCLUDED.scope,
  description = EXCLUDED.description;

-- ------------------------------------------------------------------------------
-- 4. Role <-> Permission Mappings (207 total across 15 system roles)
-- Matches packages/api-contracts/src/rbac/role-permissions.ts 1:1.
-- ------------------------------------------------------------------------------
WITH desired_mappings AS (
  -- platform_super_admin (20)
  SELECT 'platform_super_admin'::text AS role_key, perm_key
  FROM unnest(ARRAY[
    'platform.schools.view',
    'platform.schools.manage',
    'platform.billing.manage',
    'platform.audit.view',
    'school.settings.view',
    'school.settings.manage',
    'campuses.view',
    'campuses.manage',
    'academics.view',
    'academics.setup.manage',
    'users.view',
    'users.invite',
    'users.manage',
    'users.suspend',
    'roles.manage',
    'integrations.view',
    'integrations.manage',
    'audit.view',
    'storage.signed_url.issue',
    'privacy.sar.manage'
  ]) AS perm_key

  UNION ALL
  -- platform_support (8)
  SELECT 'platform_support', perm_key
  FROM unnest(ARRAY[
    'platform.schools.view',
    'platform.audit.view',
    'school.settings.view',
    'campuses.view',
    'users.view',
    'students.view',
    'integrations.view',
    'audit.view'
  ]) AS perm_key

  UNION ALL
  -- platform_billing (2)
  SELECT 'platform_billing', perm_key
  FROM unnest(ARRAY[
    'platform.schools.view',
    'platform.billing.manage'
  ]) AS perm_key

  UNION ALL
  -- school_owner (49: all non-platform.* permissions)
  SELECT 'school_owner', p.key
  FROM public.permissions p
  WHERE p.key NOT LIKE 'platform.%'

  UNION ALL
  -- school_admin (40)
  SELECT 'school_admin', perm_key
  FROM unnest(ARRAY[
    'school.settings.view',
    'school.settings.manage',
    'campuses.view',
    'campuses.manage',
    'academics.view',
    'academics.setup.manage',
    'academics.timetables.manage',
    'users.view',
    'users.invite',
    'users.manage',
    'users.suspend',
    'roles.manage',
    'admissions.view',
    'admissions.manage',
    'admissions.approve',
    'students.view',
    'students.manage',
    'staff.view',
    'staff.manage',
    'hr.leave.approve',
    'attendance.view',
    'attendance.mark',
    'results.view',
    'results.enter',
    'finance.view',
    'finance.setup',
    'communications.send',
    'communications.templates.manage',
    'library.manage',
    'hostel.manage',
    'transport.manage',
    'inventory.manage',
    'integrations.view',
    'integrations.manage',
    'audit.view',
    'storage.signed_url.issue',
    'analytics.view',
    'reports.export',
    'privacy.sar.manage',
    'automations.manage'
  ]) AS perm_key

  UNION ALL
  -- principal_head (25)
  SELECT 'principal_head', perm_key
  FROM unnest(ARRAY[
    'school.settings.view',
    'campuses.view',
    'academics.view',
    'academics.setup.manage',
    'academics.timetables.manage',
    'users.view',
    'admissions.view',
    'admissions.approve',
    'students.view',
    'students.manage',
    'staff.view',
    'staff.manage',
    'hr.leave.approve',
    'attendance.view',
    'attendance.mark',
    'results.view',
    'results.enter',
    'results.approve',
    'results.publish',
    'finance.view',
    'communications.send',
    'audit.view',
    'storage.signed_url.issue',
    'analytics.view',
    'reports.export'
  ]) AS perm_key

  UNION ALL
  -- bursar_accountant (16)
  SELECT 'bursar_accountant', perm_key
  FROM unnest(ARRAY[
    'school.settings.view',
    'campuses.view',
    'students.view',
    'staff.view',
    'finance.view',
    'finance.setup',
    'finance.collect',
    'finance.reconcile',
    'finance.expenses.manage',
    'payroll.view',
    'payroll.run',
    'integrations.view',
    'communications.send',
    'storage.signed_url.issue',
    'analytics.view',
    'reports.export'
  ]) AS perm_key

  UNION ALL
  -- registrar_admissions (12)
  SELECT 'registrar_admissions', perm_key
  FROM unnest(ARRAY[
    'school.settings.view',
    'campuses.view',
    'academics.view',
    'users.view',
    'admissions.view',
    'admissions.manage',
    'admissions.approve',
    'students.view',
    'students.manage',
    'results.view',
    'communications.send',
    'storage.signed_url.issue'
  ]) AS perm_key

  UNION ALL
  -- class_teacher (8)
  SELECT 'class_teacher', perm_key
  FROM unnest(ARRAY[
    'academics.view',
    'students.view',
    'attendance.view',
    'attendance.mark',
    'results.view',
    'results.enter',
    'communications.send',
    'storage.signed_url.issue'
  ]) AS perm_key

  UNION ALL
  -- teacher (6)
  SELECT 'teacher', perm_key
  FROM unnest(ARRAY[
    'academics.view',
    'students.view',
    'attendance.view',
    'attendance.mark',
    'results.view',
    'results.enter'
  ]) AS perm_key

  UNION ALL
  -- librarian (2)
  SELECT 'librarian', perm_key
  FROM unnest(ARRAY[
    'students.view',
    'library.manage'
  ]) AS perm_key

  UNION ALL
  -- hostel_warden (4)
  SELECT 'hostel_warden', perm_key
  FROM unnest(ARRAY[
    'students.view',
    'attendance.view',
    'attendance.mark',
    'hostel.manage'
  ]) AS perm_key

  UNION ALL
  -- transport_officer (2)
  SELECT 'transport_officer', perm_key
  FROM unnest(ARRAY[
    'students.view',
    'transport.manage'
  ]) AS perm_key

  UNION ALL
  -- parent_guardian (7)
  SELECT 'parent_guardian', perm_key
  FROM unnest(ARRAY[
    'students.view',
    'attendance.view',
    'results.view',
    'finance.view',
    'finance.collect',
    'portal.parent.access',
    'storage.signed_url.issue'
  ]) AS perm_key

  UNION ALL
  -- student (6)
  SELECT 'student', perm_key
  FROM unnest(ARRAY[
    'academics.view',
    'students.view',
    'attendance.view',
    'results.view',
    'portal.student.access',
    'storage.signed_url.issue'
  ]) AS perm_key
),
resolved_pairs AS (
  SELECT r.id AS role_id, p.id AS permission_id
  FROM desired_mappings dm
  JOIN public.roles r
    ON r.key = dm.role_key
   AND r.school_id IS NULL
   AND r.is_system = true
   AND r.deleted_at IS NULL
  JOIN public.permissions p
    ON p.key = dm.perm_key
),
deleted_stale AS (
  DELETE FROM public.role_permissions rp
  USING public.roles r
  WHERE rp.role_id = r.id
    AND r.school_id IS NULL
    AND r.is_system = true
    AND r.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM resolved_pairs dp
      WHERE dp.role_id = rp.role_id
        AND dp.permission_id = rp.permission_id
    )
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT role_id, permission_id
FROM resolved_pairs
ON CONFLICT (role_id, permission_id) DO NOTHING;
