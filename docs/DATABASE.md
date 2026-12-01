# Database Schema, RLS & Storage Specification

**Engine:** PostgreSQL 16/17 (Supabase compatible)  
**Extensions:** `pgcrypto` (`gen_random_uuid()`, `digest()`)  
**Phase 1 Scope:** 27 Tables + 5 Private Storage Buckets  

---

## 1. Global Schema Conventions & Standards

1. **Primary Keys:** Every table uses `id uuid PRIMARY KEY DEFAULT gen_random_uuid()` (except `profiles.id` referencing `auth.users(id)` and composite join tables like `role_permissions`).
2. **UTC Timestamps:** Mutable tables include `created_at timestamptz NOT NULL DEFAULT now()` and `updated_at timestamptz NOT NULL DEFAULT now()`, maintained automatically by the `public.set_updated_at()` `BEFORE UPDATE` trigger.
3. **Soft Delete Pattern:** Tenant and directory tables include `deleted_at timestamptz NULL` and `deleted_by uuid NULL REFERENCES auth.users(id)`. Active queries filter `deleted_at IS NULL`. Unique business identifiers (`code`, `admission_number`, `staff_number`, `slug`) use **partial unique indexes** (`WHERE deleted_at IS NULL`) so soft-deleted codes can be reclaimed cleanly without breaking historical foreign keys.
4. **Financial Precision:** Monetary columns exclusively use `NUMERIC(14, 2)` (supporting up to `999,999,999,999.99`, never `FLOAT`, `REAL`, or `DOUBLE PRECISION`), paired with `currency CHAR(3) NOT NULL DEFAULT 'GHS'` and `CHECK` constraints enforcing valid bounds (`>= 0` or `> 0`).
5. **Ghana & International Localization:**
   - Default currency `'GHS'`, timezone `'Africa/Accra'`, locale `'en-GH'`, country `'GH'`.
   - Phone numbers stored in strict E.164 (`+233XXXXXXXXX` for Ghana).
   - Statutory IDs (`ghana_card_masked`, `ghana_card_hash`, `nhis_number_masked`, `ssnit_number_masked`, `tin_number_masked`) are stored masked/hashed to uphold Ghana Data Protection Act, 2012 (Act 843) minimization rules.
6. **Immutable Audit Trail:** `audit_logs` omits `updated_at` and `deleted_at` and blocks `UPDATE` and `DELETE` unconditionally via a `BEFORE UPDATE OR DELETE` trigger raising SQLSTATE `42501` (`'audit_logs is immutable'`).

---

## 2. Entity-Relationship Overview

```text
[Platform & Tenant Hierarchy - 12 Tables]
platform_organizations ──< schools ──< school_subscriptions >── subscription_plans
                             │
                             ├──< campuses
                             ├──< academic_years ──< academic_terms
                             ├──< departments ──< classes
                             ├──< staff
                             └──< students ──< guardian_students >── profiles

[Auth, RBAC, Invitations & Security - 9 Tables]
auth.users ── profiles ──┬──< platform_memberships >── roles ──< role_permissions >── permissions
                         ├──< school_memberships   >── roles
                         ├──< invitations
                         ├──< audit_logs
                         └──< idempotency_keys

[Notifications, Payments & Storage - 6 Tables]
schools ──┬──< notifications ──< notification_deliveries
          ├──< notification_provider_configs
          ├──< payment_provider_configs
          ├──< payment_transactions
          └──< file_assets  <──>  storage.buckets (5 private buckets)
```

---

## 3. Complete 27-Table Schema Catalog

### Group A: Platform & Tenant Hierarchy (12 Tables)

#### 1. `platform_organizations` (Scope: `platform`)
- **Columns:** `id uuid PK`, `code varchar(32) UNIQUE NOT NULL`, `name text NOT NULL`, `legal_name text NOT NULL`, `country_code CHAR(2) NOT NULL DEFAULT 'GH'`, `dpc_registration_number varchar(64)`, `privacy_officer_email text`, `default_currency CHAR(3) NOT NULL DEFAULT 'GHS'`, `created_at timestamptz`, `updated_at timestamptz`.
- **Notes:** Seeded with Master Made Enterprise Ltd (`MASTER_MADE`).

#### 2. `subscription_plans` (Scope: `global_catalog`)
- **Columns:** `id uuid PK`, `code varchar(40) NOT NULL`, `name text NOT NULL`, `billing_cycle varchar(16) NOT NULL CHECK (billing_cycle IN ('monthly','termly','annual','custom'))`, `base_price NUMERIC(14,2) NOT NULL CHECK (base_price >= 0)`, `currency CHAR(3) NOT NULL DEFAULT 'GHS'`, `max_students integer CHECK (max_students IS NULL OR max_students > 0)`, `max_campuses integer CHECK (max_campuses IS NULL OR max_campuses > 0)`, `features jsonb NOT NULL DEFAULT '{}'`, `is_active boolean NOT NULL DEFAULT true`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(code) WHERE deleted_at IS NULL`.

#### 3. `schools` (Scope: `tenant` root)
- **Columns:** `id uuid PK`, `platform_org_id uuid NOT NULL REFERENCES platform_organizations(id) ON DELETE RESTRICT`, `code varchar(32) NOT NULL`, `name text NOT NULL`, `short_name varchar(60)`, `slug varchar(80) NOT NULL`, `school_type varchar(24) NOT NULL CHECK (school_type IN ('PRESCHOOL','BASIC','SHS','TVET','COMBINED','INTERNATIONAL'))`, `curriculum_framework varchar(24) NOT NULL CHECK (curriculum_framework IN ('NACCA_GES','WAEC_WASSCE','CAMBRIDGE','IB','CUSTOM'))`, `term_system varchar(16) NOT NULL CHECK (term_system IN ('TRIMESTER','SEMESTER','QUARTER'))`, `ges_school_code varchar(40)`, `emis_code varchar(40)`, `dpc_registration_number varchar(60)`, `country_code CHAR(2) NOT NULL DEFAULT 'GH'`, `region varchar(80) NOT NULL`, `district varchar(100)`, `address_line text`, `gps_digital_address varchar(20)`, `phone_e164 varchar(20)`, `email text`, `website text`, `default_currency CHAR(3) NOT NULL DEFAULT 'GHS'`, `timezone varchar(64) NOT NULL DEFAULT 'Africa/Accra'`, `locale varchar(16) NOT NULL DEFAULT 'en-GH'`, `brand_primary_hex CHAR(7) CHECK (brand_primary_hex IS NULL OR brand_primary_hex ~ '^#[0-9A-Fa-f]{6}$')`, `brand_accent_hex CHAR(7) CHECK (brand_accent_hex IS NULL OR brand_accent_hex ~ '^#[0-9A-Fa-f]{6}$')`, `logo_storage_path text`, `motto text`, `branding jsonb NOT NULL DEFAULT '{}'`, `status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('trial','active','suspended','archived'))`, `data_residency_region varchar(32) NOT NULL DEFAULT 'af-south-1'`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(code) WHERE deleted_at IS NULL`; partial unique `(slug) WHERE deleted_at IS NULL`; index `(platform_org_id, status)`.

#### 4. `school_subscriptions` (Scope: `tenant` / `platform`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `plan_id uuid NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT`, `status varchar(16) NOT NULL CHECK (status IN ('trialing','active','past_due','grace','suspended','cancelled'))`, `starts_at timestamptz NOT NULL`, `ends_at timestamptz`, `grace_until timestamptz`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** `(school_id, status) WHERE deleted_at IS NULL`.

#### 5. `campuses` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `code varchar(24) NOT NULL`, `name text NOT NULL`, `is_main boolean NOT NULL DEFAULT false`, `region varchar(80)`, `district varchar(100)`, `address_line text`, `gps_digital_address varchar(20)`, `phone_e164 varchar(20)`, `email text`, `status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive'))`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, code) WHERE deleted_at IS NULL`; partial unique `(school_id) WHERE is_main = true AND deleted_at IS NULL`.

#### 6. `academic_years` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `name varchar(40) NOT NULL`, `start_date date NOT NULL`, `end_date date NOT NULL`, `is_current boolean NOT NULL DEFAULT false`, `status varchar(16) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','closed'))`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Constraints & Indexes:** `CHECK (end_date > start_date)`; partial unique `(school_id, name) WHERE deleted_at IS NULL`; partial unique `(school_id) WHERE is_current = true AND deleted_at IS NULL`.

#### 7. `academic_terms` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `academic_year_id uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT`, `name varchar(60) NOT NULL`, `sequence_no smallint NOT NULL CHECK (sequence_no > 0)`, `start_date date NOT NULL`, `end_date date NOT NULL`, `is_current boolean NOT NULL DEFAULT false`, `status varchar(16) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','closed'))`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Constraints & Indexes:** `CHECK (end_date > start_date)`; partial unique `(school_id, academic_year_id, sequence_no) WHERE deleted_at IS NULL`; partial unique `(school_id) WHERE is_current = true AND deleted_at IS NULL`.

#### 8. `departments` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `campus_id uuid NULL REFERENCES campuses(id) ON DELETE SET NULL`, `code varchar(24) NOT NULL`, `name text NOT NULL`, `head_staff_id uuid NULL` (FK added via `ALTER TABLE` after `staff`), `status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive'))`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, code) WHERE deleted_at IS NULL`.

#### 9. `classes` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `campus_id uuid NULL REFERENCES campuses(id) ON DELETE SET NULL`, `academic_year_id uuid NULL REFERENCES academic_years(id) ON DELETE SET NULL`, `department_id uuid NULL REFERENCES departments(id) ON DELETE SET NULL`, `code varchar(24) NOT NULL`, `name varchar(80) NOT NULL`, `grade_level varchar(40) NOT NULL`, `stream varchar(60)`, `capacity integer CHECK (capacity IS NULL OR capacity > 0)`, `class_teacher_staff_id uuid NULL` (FK added via `ALTER TABLE` after `staff`), `status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived'))`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, code) WHERE deleted_at IS NULL`; composite `(school_id, academic_year_id) WHERE deleted_at IS NULL`.

#### 10. `staff` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `campus_id uuid NULL REFERENCES campuses(id) ON DELETE SET NULL`, `profile_id uuid NULL REFERENCES profiles(id) ON DELETE SET NULL`, `department_id uuid NULL REFERENCES departments(id) ON DELETE SET NULL`, `staff_number varchar(40) NOT NULL`, `first_name varchar(80) NOT NULL`, `middle_name varchar(80)`, `last_name varchar(80) NOT NULL`, `gender varchar(24) NOT NULL CHECK (gender IN ('male','female','other','prefer_not_to_say'))`, `date_of_birth date`, `phone_e164 varchar(20)`, `email text`, `region varchar(80)`, `district varchar(100)`, `gps_digital_address varchar(20)`, `ghana_card_masked varchar(32)`, `ghana_card_hash char(64)`, `ssnit_number_masked varchar(32)`, `tin_number_masked varchar(32)`, `ges_staff_id varchar(40)`, `ntc_license_number varchar(40)`, `employment_type varchar(24) NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time','part_time','contract','national_service'))`, `designation varchar(100) NOT NULL`, `hire_date date`, `status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','on_leave','suspended','terminated'))`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, staff_number) WHERE deleted_at IS NULL`; index `(school_id, deleted_at)`.

#### 11. `students` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `campus_id uuid NULL REFERENCES campuses(id) ON DELETE SET NULL`, `profile_id uuid NULL REFERENCES profiles(id) ON DELETE SET NULL`, `current_class_id uuid NULL REFERENCES classes(id) ON DELETE SET NULL`, `admission_number varchar(40) NOT NULL`, `first_name varchar(80) NOT NULL`, `middle_name varchar(80)`, `last_name varchar(80) NOT NULL`, `gender varchar(24) NOT NULL CHECK (gender IN ('male','female','other','prefer_not_to_say'))`, `date_of_birth date NOT NULL`, `nationality CHAR(2) NOT NULL DEFAULT 'GH'`, `region varchar(80)`, `district varchar(100)`, `gps_digital_address varchar(20)`, `nhis_number_masked varchar(32)`, `ghana_card_masked varchar(32)`, `bece_index_number varchar(20)`, `wassce_index_number varchar(20)`, `admission_date date`, `boarding_status varchar(16) NOT NULL DEFAULT 'day' CHECK (boarding_status IN ('day','boarding'))`, `enrollment_status varchar(16) NOT NULL DEFAULT 'active' CHECK (enrollment_status IN ('applicant','active','graduated','transferred','withdrawn','suspended'))`, `guardian_consent_at timestamptz NULL`, `guardian_consent_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL`, `anonymized_at timestamptz NULL`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, admission_number) WHERE deleted_at IS NULL`; composite `(school_id, current_class_id, enrollment_status) WHERE deleted_at IS NULL`.

#### 12. `guardian_students` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `guardian_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`, `student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE`, `relationship varchar(24) NOT NULL CHECK (relationship IN ('mother','father','guardian','sponsor'))`, `is_primary_contact boolean NOT NULL DEFAULT false`, `is_fee_payer boolean NOT NULL DEFAULT false`, `can_pickup boolean NOT NULL DEFAULT false`, `consent_granted boolean NOT NULL DEFAULT false`, `consent_granted_at timestamptz`, `consent_revoked_at timestamptz`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, guardian_profile_id, student_id) WHERE deleted_at IS NULL`.

---

### Group B: Auth, RBAC, Invitations & Security (9 Tables)

#### 13. `profiles` (Scope: `user`)
- **Columns:** `id uuid PK REFERENCES auth.users(id) ON DELETE CASCADE`, `email text NOT NULL`, `phone_e164 varchar(20)`, `full_name text NOT NULL`, `avatar_path text`, `default_locale varchar(16) NOT NULL DEFAULT 'en-GH'`, `account_status varchar(16) NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','suspended','deactivated'))`, `last_login_at timestamptz`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.

#### 14. `roles` (Scope: `global_catalog` | `tenant`)
- **Columns:** `id uuid PK`, `scope varchar(16) NOT NULL CHECK (scope IN ('platform','school'))`, `school_id uuid NULL REFERENCES schools(id) ON DELETE CASCADE`, `key varchar(64) NOT NULL`, `name text NOT NULL`, `description text NOT NULL DEFAULT ''`, `is_system boolean NOT NULL DEFAULT true`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Constraints & Indexes:** `CHECK ((scope = 'platform' AND school_id IS NULL) OR (scope = 'school'))`; partial unique `(scope, COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid), key) WHERE deleted_at IS NULL`.

#### 15. `permissions` (Scope: `global_catalog`)
- **Columns:** `id uuid PK`, `key varchar(100) UNIQUE NOT NULL`, `domain varchar(48) NOT NULL`, `description text NOT NULL`, `scope varchar(16) NOT NULL CHECK (scope IN ('platform','school','both'))`, `created_at timestamptz NOT NULL DEFAULT now()`.

#### 16. `role_permissions` (Scope: `global_catalog` | `tenant`)
- **Columns:** `role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE`, `permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE`, `PRIMARY KEY (role_id, permission_id)`.

#### 17. `platform_memberships` (Scope: `platform`)
- **Columns:** `id uuid PK`, `profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`, `role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT`, `status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deactivated'))`, `granted_by uuid REFERENCES profiles(id) ON DELETE SET NULL`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(profile_id, role_id) WHERE deleted_at IS NULL`.

#### 18. `school_memberships` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`, `role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT`, `campus_ids uuid[] NULL`, `is_default boolean NOT NULL DEFAULT false`, `status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','suspended','deactivated'))`, `activated_at timestamptz`, `suspended_at timestamptz`, `suspension_reason text`, `invited_by uuid REFERENCES profiles(id) ON DELETE SET NULL`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, profile_id) WHERE deleted_at IS NULL`; composite `(profile_id, status) WHERE deleted_at IS NULL`.

#### 19. `invitations` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `campus_id uuid NULL REFERENCES campuses(id) ON DELETE SET NULL`, `role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT`, `email text NOT NULL`, `phone_e164 varchar(20)`, `token_hash text UNIQUE NOT NULL`, `invited_by uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`, `status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked','expired'))`, `expires_at timestamptz NOT NULL`, `accepted_at timestamptz`, `accepted_by uuid REFERENCES profiles(id) ON DELETE SET NULL`, `revoked_at timestamptz`, `created_at`, `updated_at`.
- **Security Note:** Never stores plaintext invite tokens; only SHA-256 `token_hash`. Partial unique `(school_id, lower(email)) WHERE status = 'pending'`.

#### 20. `audit_logs` (Scope: `tenant` | `platform`, **Append-Only Immutable**)
- **Columns:** `id uuid PK`, `school_id uuid NULL REFERENCES schools(id) ON DELETE RESTRICT`, `actor_id uuid NULL`, `actor_role varchar(64)`, `event_category varchar(24) NOT NULL CHECK (event_category IN ('auth','rbac','tenant','admin','payment','notification','storage','privacy'))`, `action varchar(120) NOT NULL`, `resource_type varchar(64)`, `resource_id uuid`, `severity varchar(16) NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','critical'))`, `request_id uuid`, `ip_address inet`, `user_agent text`, `before_state jsonb`, `after_state jsonb`, `created_at timestamptz NOT NULL DEFAULT now()`.
- **Immutability:** No `updated_at`, no `deleted_at`. Trigger `prevent_audit_log_mutation()` (`BEFORE UPDATE OR DELETE FOR EACH ROW`) raises SQLSTATE `42501` (`'audit_logs is immutable'`).
- **Indexes:** `(school_id, created_at DESC)`, `(actor_id, created_at DESC)`, `(event_category, created_at DESC)`.

#### 21. `idempotency_keys` (Scope: `tenant` | `user`)
- **Columns:** `id uuid PK`, `school_id uuid NULL REFERENCES schools(id) ON DELETE CASCADE`, `actor_id uuid NOT NULL`, `idempotency_key varchar(128) NOT NULL`, `request_method varchar(10) NOT NULL`, `request_path text NOT NULL`, `request_hash varchar(64) NOT NULL`, `response_status integer`, `response_body jsonb`, `expires_at timestamptz NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`.
- **Indexes:** Unique `(actor_id, COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid), idempotency_key)`.

---

### Group C: Notification, Payment & Storage Foundation (6 Tables)

#### 22. `notifications` (Scope: `tenant` + `user`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `recipient_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`, `channel varchar(24) NOT NULL DEFAULT 'in_app' CHECK (channel IN ('email','sms','whatsapp','push','in_app'))`, `title text NOT NULL`, `body text NOT NULL`, `category varchar(48)`, `action_url text`, `metadata jsonb NOT NULL DEFAULT '{}'`, `read_at timestamptz NULL`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** `(school_id, recipient_profile_id, read_at) WHERE deleted_at IS NULL`.

#### 23. `notification_provider_configs` (Scope: `tenant` | `platform`)
- **Columns:** `id uuid PK`, `school_id uuid NULL REFERENCES schools(id) ON DELETE CASCADE`, `channel varchar(24) NOT NULL CHECK (channel IN ('email','sms','whatsapp','push','in_app'))`, `provider_key varchar(32) NOT NULL CHECK (provider_key IN ('resend','smtp','hubtel_sms','arkesel_sms','meta_whatsapp','fcm_push','db_in_app'))`, `is_enabled boolean NOT NULL DEFAULT false`, `config_public jsonb NOT NULL DEFAULT '{}'`, `secret_ref varchar(128)`, `health_status varchar(24) NOT NULL DEFAULT 'NOT_CONFIGURED' CHECK (health_status IN ('READY','NOT_CONFIGURED','DEGRADED'))`, `last_checked_at timestamptz`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid), channel, provider_key) WHERE deleted_at IS NULL`.

#### 24. `notification_deliveries` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `notification_id uuid NULL REFERENCES notifications(id) ON DELETE SET NULL`, `channel varchar(24) NOT NULL`, `provider_key varchar(32) NOT NULL`, `recipient_address text NOT NULL`, `status varchar(32) NOT NULL CHECK (status IN ('queued','sent','delivered','failed','failed_not_configured'))`, `provider_message_id text`, `error_code varchar(64)`, `error_message text`, `idempotency_key varchar(128)`, `created_at`, `updated_at`.
- **Indexes:** `(school_id, status, created_at DESC)`.

#### 25. `payment_provider_configs` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `provider_key varchar(32) NOT NULL CHECK (provider_key IN ('paystack','mtn_momo','telecel_cash','at_money','bank_transfer','manual'))`, `display_name text NOT NULL`, `is_enabled boolean NOT NULL DEFAULT false`, `mode varchar(16) NOT NULL DEFAULT 'test' CHECK (mode IN ('test','live'))`, `config_public jsonb NOT NULL DEFAULT '{}'`, `secret_ref varchar(128)`, `supported_currencies CHAR(3)[] NOT NULL DEFAULT '{GHS}'`, `health_status varchar(24) NOT NULL DEFAULT 'NOT_CONFIGURED' CHECK (health_status IN ('READY','NOT_CONFIGURED','DEGRADED'))`, `last_checked_at timestamptz`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(school_id, provider_key) WHERE deleted_at IS NULL`.

#### 26. `payment_transactions` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `student_id uuid NULL REFERENCES students(id) ON DELETE SET NULL`, `payer_profile_id uuid NULL REFERENCES profiles(id) ON DELETE SET NULL`, `provider_key varchar(32) NOT NULL`, `reference text UNIQUE NOT NULL`, `external_reference text`, `amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)`, `currency CHAR(3) NOT NULL DEFAULT 'GHS'`, `status varchar(32) NOT NULL CHECK (status IN ('initialized','pending','pending_verification','succeeded','failed','cancelled','refunded'))`, `idempotency_key varchar(128)`, `metadata jsonb NOT NULL DEFAULT '{}'`, `verified_at timestamptz`, `recorded_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** `(school_id, status, created_at DESC)`, `(school_id, student_id)`.

#### 27. `file_assets` (Scope: `tenant`)
- **Columns:** `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `bucket_id varchar(64) NOT NULL CHECK (bucket_id IN ('school-branding','student-documents','staff-documents','finance-receipts','exports-reports'))`, `object_path text NOT NULL`, `original_filename text NOT NULL`, `mime_type varchar(128) NOT NULL`, `size_bytes bigint NOT NULL CHECK (size_bytes > 0)`, `entity_type varchar(64) NOT NULL`, `entity_id uuid NOT NULL`, `uploaded_by uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`, `checksum_sha256 char(64)`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
- **Indexes:** Partial unique `(bucket_id, object_path) WHERE deleted_at IS NULL`; `(school_id, entity_type, entity_id)`.

---

## 4. RLS Policy Architecture & Helper Functions

All helper functions are defined as `SECURITY DEFINER SET search_path = public` (preventing infinite RLS recursion and search-path hijacking):

| Function | Signature | Behavior |
|---|---|---|
| `app_is_active_profile()` | `() RETURNS boolean` | Verifies `profiles.id = auth.uid() AND account_status = 'active' AND deleted_at IS NULL` |
| `app_is_platform_member(p_roles text[] DEFAULT NULL)` | `(text[]) RETURNS boolean` | Checks active `platform_memberships` + `roles.key` + `app_is_active_profile()` |
| `app_is_school_member(p_school_id uuid)` | `(uuid) RETURNS boolean` | Checks active `school_memberships` for `auth.uid()` in active/trial `schools` + `app_is_active_profile()` |
| `app_has_permission(p_school_id uuid, p_perm text)` | `(uuid, text) RETURNS boolean` | Verifies `app_is_school_member(p_school_id)` AND `role_permissions` contains `p_perm` |
| `app_is_guardian_of(p_school_id uuid, p_student_id uuid)` | `(uuid, uuid) RETURNS boolean` | Checks active `guardian_students` link for `auth.uid()` |

### RLS Policy Matrix (All 27 Tables)

All tables enable `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on tenant/user tables:

| Table | `SELECT` Policy | `INSERT` Policy | `UPDATE` Policy | `DELETE` Policy |
|---|---|---|---|---|
| `platform_organizations` | `app_is_platform_member()` | `app_is_platform_member(ARRAY['platform_super_admin'])` | `app_is_platform_member(ARRAY['platform_super_admin'])` | Denied (use soft-delete/platform admin only) |
| `subscription_plans` | Authenticated users (`is_active = true`) or platform | `app_is_platform_member(ARRAY['platform_super_admin','platform_billing'])` | Same as INSERT | Same as INSERT |
| `schools` | `app_is_school_member(id)` OR `app_is_platform_member()` | `app_is_platform_member(ARRAY['platform_super_admin'])` | `app_has_permission(id, 'school.settings.manage')` OR `platform_super_admin` | `platform_super_admin` |
| `school_subscriptions` | `app_has_permission(school_id, 'school.settings.view')` OR platform | `platform_super_admin` / `platform_billing` | Same as INSERT | `platform_super_admin` |
| `campuses` | `app_is_school_member(school_id)` (`deleted_at IS NULL`) | `app_has_permission(school_id, 'campuses.manage')` | `app_has_permission(school_id, 'campuses.manage')` | Soft-delete via UPDATE (`campuses.manage`) |
| `academic_years`, `academic_terms`, `departments`, `classes` | `app_is_school_member(school_id)` (`deleted_at IS NULL`) | `app_has_permission(school_id, 'academics.setup.manage')` | `app_has_permission(school_id, 'academics.setup.manage')` | Soft-delete via UPDATE |
| `staff` | `app_has_permission(school_id, 'staff.view')` OR `profile_id = auth.uid()` | `app_has_permission(school_id, 'staff.manage')` | `app_has_permission(school_id, 'staff.manage')` | Soft-delete via UPDATE |
| `students` | `app_has_permission(school_id, 'students.view')` (and for `parent_guardian`, `app_is_guardian_of(school_id, id)`; for `student`, `profile_id = auth.uid()`) | `app_has_permission(school_id, 'students.manage')` | `app_has_permission(school_id, 'students.manage')` | Soft-delete via UPDATE |
| `guardian_students` | `guardian_profile_id = auth.uid()` OR `app_has_permission(school_id, 'students.view')` | `app_has_permission(school_id, 'students.manage')` | `app_has_permission(school_id, 'students.manage')` | Soft-delete via UPDATE |
| `profiles` | `id = auth.uid()` OR co-member in active school with `users.view` OR platform | `id = auth.uid()` (via trigger/signup) | `id = auth.uid()` (excluding `account_status`) | Denied |
| `roles`, `permissions`, `role_permissions` | Authenticated users (`scope = 'platform'` or `school_id IS NULL` or `app_is_school_member(school_id)`) | `app_has_permission(school_id, 'roles.manage')` (custom roles) | Same as INSERT (when `is_system = false`) | Same as UPDATE |
| `platform_memberships` | `profile_id = auth.uid()` OR `app_is_platform_member()` | `platform_super_admin` | `platform_super_admin` | `platform_super_admin` |
| `school_memberships` | `profile_id = auth.uid()` OR `app_has_permission(school_id, 'users.view')` OR platform | `app_has_permission(school_id, 'users.invite')` | `app_has_permission(school_id, 'users.manage')` / `users.suspend` / `roles.manage` | Soft-delete via UPDATE |
| `invitations` | `app_has_permission(school_id, 'users.view')` | `app_has_permission(school_id, 'users.invite')` | `app_has_permission(school_id, 'users.invite')` | Denied |
| `audit_logs` | `app_has_permission(school_id, 'audit.view')` OR `app_is_platform_member(ARRAY['platform_super_admin','platform_support'])` | `actor_id = auth.uid()` AND (`school_id IS NULL` OR `app_is_school_member(school_id)`) | **DENIED (Trigger + No Policy)** | **DENIED (Trigger + No Policy)** |
| `idempotency_keys` | `actor_id = auth.uid()` | `actor_id = auth.uid()` | `actor_id = auth.uid()` | `actor_id = auth.uid()` (TTL cleanup) |
| `notifications` | `recipient_profile_id = auth.uid()` AND `app_is_school_member(school_id)` | `app_has_permission(school_id, 'communications.send')` or system | `recipient_profile_id = auth.uid()` (marking `read_at`) | Denied |
| `notification_provider_configs`, `payment_provider_configs` | `app_has_permission(school_id, 'integrations.view')` | `app_has_permission(school_id, 'integrations.manage')` | `app_has_permission(school_id, 'integrations.manage')` | Soft-delete via UPDATE |
| `notification_deliveries` | `app_has_permission(school_id, 'integrations.view')` or `communications.send` | `app_has_permission(school_id, 'communications.send')` | Server-only delivery callback | Denied |
| `payment_transactions` | `app_has_permission(school_id, 'finance.view')` OR `payer_profile_id = auth.uid()` | `app_has_permission(school_id, 'finance.collect')` | `app_has_permission(school_id, 'finance.reconcile')` | Denied |
| `file_assets` | `app_is_school_member(school_id)` (scoped by entity permission) | `app_has_permission(school_id, 'storage.signed_url.issue')` | `app_has_permission(school_id, 'storage.signed_url.issue')` | Soft-delete via UPDATE |

---

## 5. Private Supabase Storage Buckets & Signed-URL Model

All 5 buckets are created with `public = false` (private). Unauthenticated public URLs are disabled.

| Bucket ID | Purpose | Allowed MIME Types | Max Size | Object Path Convention |
|---|---|---|---|---|
| `school-branding` | School logos & crest assets | `image/png`, `image/jpeg`, `image/webp` (SVG excluded for XSS safety) | 2 MB | `{school_id}/school/{school_id}/{uuid}_{filename}` |
| `student-documents` | Birth certificates, BECE/WASSCE slips, photos, transfers | `application/pdf`, `image/png`, `image/jpeg`, `image/webp` | 10 MB | `{school_id}/student/{student_id}/{uuid}_{filename}` |
| `staff-documents` | Staff IDs, NTC licenses, contracts, payslips | `application/pdf`, `image/png`, `image/jpeg`, `image/webp` | 10 MB | `{school_id}/staff/{staff_id}/{uuid}_{filename}` |
| `finance-receipts` | Payment receipts & bank deposit slips | `application/pdf`, `image/png`, `image/jpeg`, `image/webp` | 5 MB | `{school_id}/receipt/{tx_id}/{uuid}_{filename}` |
| `exports-reports` | Report cards, EMIS exports, Act 843 SAR bundles | `application/pdf`, `text/csv`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | 25 MB | `{school_id}/export/{export_id}/{uuid}_{filename}` |

### `storage.objects` RLS & Signed-URL Flow

1. Every object path MUST begin with `{school_id}/` where `(storage.foldername(name))[1]` casts safely to `uuid` and satisfies `app_is_school_member(school_id)`.
2. Clients never upload or download directly by guessing paths. They call `POST /api/v1/storage/signed-upload` or `POST /api/v1/storage/signed-download`:
   - Server enforces `requireAuth() -> requireTenant() -> requirePermission('storage.signed_url.issue')`.
   - Server validates `safeObjectRelativePathSchema` (rejecting `..`, leading `/`, `\`, control chars) and verifies entity ownership against `ctx.schoolId`.
   - Server issues short-lived signed URLs (`60s` to `300s`).

---

## 6. Migration & Seed Strategy

Ordered migrations live in `supabase/migrations/`:

1. `0001_extensions_and_helpers.sql`: `pgcrypto`, `set_updated_at()`, `prevent_audit_log_mutation()`
2. `0002_platform_and_schools.sql`: `platform_organizations`, `subscription_plans`, `schools`, `school_subscriptions`, `campuses`
3. `0003_academic_hierarchy.sql`: `academic_years`, `academic_terms`, `departments`, `classes`, `staff`, `students`, `guardian_students` + deferred FKs
4. `0004_rbac_and_audit.sql`: `profiles`, `roles`, `permissions`, `role_permissions`, `platform_memberships`, `school_memberships`, `invitations`, `audit_logs`, `idempotency_keys`
5. `0005_ops_payments_storage.sql`: `notifications`, `notification_provider_configs`, `notification_deliveries`, `payment_provider_configs`, `payment_transactions`, `file_assets`
6. `0006_rls_policies.sql`: RLS helper functions + `ENABLE/FORCE ROW LEVEL SECURITY` + all table policies
7. `0007_storage_buckets_and_policies.sql`: 5 private buckets + `storage.objects` RLS policies
8. `0008_seed_system_rbac.sql`: Idempotent seed of `platform_organizations` (`MASTER_MADE`), 15 system roles, 53 canonical permissions, and `role_permissions` mappings

`supabase/seed.sql` provisions **two independent test schools** (`Accra Ridge Academy` and `Kumasi Royal International School`) plus multi-school test users strictly for local/staging testing and automated RLS isolation suites (`tests/db/`, `tests/security/`, `tests/e2e/`).
