# Phase 2 Specification: Admissions & Student Information System (SIS)

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phase 1 (`schools`, `campuses`, `academic_years`, `academic_terms`, `classes`, `students`, `guardian_students`, `student-documents` private bucket).
- **Business Objectives:** Digitize the complete student lifecycle from online/walk-in admissions and Ghanaian BECE/CSSPS placement intake through verified Act 843 guardian consent capture, multi-year class enrollment/promotion, transfers, and student ID card issuance.

---

## 2. Database Schema Additions & Alterations

All new tables include `id uuid PK DEFAULT gen_random_uuid()`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `created_at`, `updated_at` (`set_updated_at()`), `deleted_at`, and `deleted_by`.

### 2.1 `admission_cycles`
- `id uuid PK`, `school_id uuid FK`, `academic_year_id uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT`
- `name varchar(120) NOT NULL`, `opens_at timestamptz NOT NULL`, `closes_at timestamptz NOT NULL` (`CHECK (closes_at > opens_at)`)
- `application_fee NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (application_fee >= 0)`, `currency CHAR(3) NOT NULL DEFAULT 'GHS'`
- `status varchar(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed'))`
- Partial unique index: `(school_id, academic_year_id, name) WHERE deleted_at IS NULL`.

### 2.2 `admission_applications`
- `id uuid PK`, `school_id uuid FK`, `cycle_id uuid NOT NULL REFERENCES admission_cycles(id) ON DELETE RESTRICT`
- `campus_id uuid NULL REFERENCES campuses(id) ON DELETE SET NULL`, `target_class_id uuid NULL REFERENCES classes(id) ON DELETE SET NULL`
- `application_number varchar(40) NOT NULL`, `applicant_first_name varchar(80) NOT NULL`, `applicant_last_name varchar(80) NOT NULL`
- `date_of_birth date NOT NULL`, `gender varchar(24) NOT NULL CHECK (gender IN ('male','female','other','prefer_not_to_say'))`
- `guardian_name varchar(160) NOT NULL`, `guardian_phone_e164 varchar(20) NOT NULL`, `guardian_email text`
- `bece_index_number varchar(20)`, `cssps_placement_code varchar(32)`, `previous_school text`
- `status varchar(24) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','interview_scheduled','offered','accepted','enrolled','rejected','waitlisted'))`
- `reviewed_by uuid NULL REFERENCES profiles(id)`, `decision_notes text`, `converted_student_id uuid NULL REFERENCES students(id) ON DELETE SET NULL`
- Partial unique index: `(school_id, application_number) WHERE deleted_at IS NULL`; composite `(school_id, cycle_id, status) WHERE deleted_at IS NULL`.

### 2.3 `student_enrollments`
- `id uuid PK`, `school_id uuid FK`, `student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE`
- `academic_year_id uuid NOT NULL REFERENCES academic_years(id)`, `academic_term_id uuid NULL REFERENCES academic_terms(id)`
- `class_id uuid NOT NULL REFERENCES classes(id)`, `status varchar(24) NOT NULL CHECK (status IN ('enrolled','promoted','repeated','transferred_out','graduated','withdrawn'))`
- `enrolled_at timestamptz NOT NULL DEFAULT now()`, `promoted_from_enrollment_id uuid NULL REFERENCES student_enrollments(id)`
- Partial unique index: `(school_id, student_id, academic_year_id, COALESCE(academic_term_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE deleted_at IS NULL`.

### 2.4 `student_transfers`
- `id uuid PK`, `school_id uuid FK`, `student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE`
- `direction varchar(16) NOT NULL CHECK (direction IN ('incoming','outgoing'))`
- `external_school_name text NOT NULL`, `transfer_date date NOT NULL`, `reason text`
- `clearance_status varchar(24) NOT NULL DEFAULT 'pending' CHECK (clearance_status IN ('pending','cleared','blocked_arrears'))`
- `letter_asset_id uuid NULL REFERENCES file_assets(id) ON DELETE SET NULL`, `approved_by uuid NULL REFERENCES profiles(id)`.

### 2.5 `guardian_consents`
- `id uuid PK`, `school_id uuid FK`, `student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE`
- `guardian_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`
- `consent_type varchar(32) NOT NULL CHECK (consent_type IN ('core_processing','photo_media','health_nhis','external_messaging','third_party_ai'))`
- `granted boolean NOT NULL`, `granted_at timestamptz`, `revoked_at timestamptz`, `ip_address inet`
- `evidence_asset_id uuid NULL REFERENCES file_assets(id) ON DELETE SET NULL`
- Partial unique index: `(school_id, student_id, guardian_profile_id, consent_type) WHERE deleted_at IS NULL`.

---

## 3. RLS Policies & Storage Bucket Usage

- All 5 tables enforce `ENABLE + FORCE ROW LEVEL SECURITY`:
  - `admission_cycles` & `admission_applications`: `SELECT` requires `admissions.view` (or `principal_head`/`school_admin`/`school_owner`); `INSERT`/`UPDATE` requires `admissions.manage`; status transition to `offered`/`enrolled`/`rejected` checked server-side with `admissions.approve`.
  - `student_enrollments` & `student_transfers`: `SELECT` for `students.view` (and `parent_guardian` via `app_is_guardian_of(school_id, student_id)`, or `student` via `profile_id = auth.uid()`); writes require `students.manage`.
  - `guardian_consents`: Guardians can `SELECT` and `INSERT`/`UPDATE` consents ONLY for students linked in `guardian_students`; `registrar_admissions` and `school_admin` can `SELECT` and record signed paper consent evidence.
- **Private Storage (`student-documents`):** Path `{school_id}/student/{student_id}/{asset_uuid}_{filename}` stores birth certificates, passport photos, CSSPS placement slips, signed consent forms, and transfer letters. Short-lived signed URLs (`60-300s`) are issued only after verifying school + ward ownership.

---

## 4. RBAC Permissions & Role Assignments

| Permission Key | Assigned Roles |
|---|---|
| `admissions.view` | `school_owner`, `school_admin`, `principal_head`, `registrar_admissions` |
| `admissions.manage` | `school_owner`, `school_admin`, `registrar_admissions` |
| `admissions.approve` | `school_owner`, `school_admin`, `principal_head`, `registrar_admissions` |
| `students.view` | `school_owner`, `school_admin`, `principal_head`, `bursar_accountant`, `registrar_admissions`, `teacher`, `class_teacher`, `librarian`, `hostel_warden`, `transport_officer`, `parent_guardian`, `student` |
| `students.manage` | `school_owner`, `school_admin`, `principal_head`, `registrar_admissions` |
| `storage.signed_url.issue` | `school_owner`, `school_admin`, `principal_head`, `bursar_accountant`, `registrar_admissions`, `class_teacher`, `parent_guardian`, `student` |

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

| Method & Path | Permission | Sync / Idempotency | Purpose |
|---|---|---|---|
| `GET/POST /api/v1/admissions/cycles` | `admissions.view` / `admissions.manage` | Cursor | Manage intake cycles |
| `GET/POST /api/v1/admissions/applications` | `admissions.view` / `admissions.manage` | `Idempotency-Key` on POST | List/create applications |
| `POST /api/v1/admissions/applications/:id/decision` | `admissions.approve` | `Idempotency-Key` | Move status (`offered`, `rejected`, `waitlisted`) |
| `POST /api/v1/admissions/applications/:id/enroll` | `admissions.approve` | `Idempotency-Key` | Atomic conversion to `students` + `student_enrollments` |
| `GET/PATCH /api/v1/students/:id` | `students.view` / `students.manage` | Delta-sync (`updated_since`, `include_deleted`) + `expected_updated_at` | Read/update student dossier |
| `GET/POST /api/v1/students/:id/guardians` | `students.view` / `students.manage` | `Idempotency-Key` | Link/update `guardian_students` |
| `POST /api/v1/students/:id/promote` | `students.manage` | `Idempotency-Key` | Bulk/single class promotion or repeat |
| `POST /api/v1/students/:id/transfer` | `students.manage` | `Idempotency-Key` | Record incoming/outgoing transfer |
| `GET/POST /api/v1/students/:id/consents` | `students.view` or Guardian | `Idempotency-Key` | Record or revoke Act 843 consents |
| `GET /api/v1/students/:id/id-card` | `students.view` | Signed asset | Generate student ID card payload/PDF |

---

## 6. Web App UI Routes & Component Architecture

- `/admissions`: Admissions pipeline summary cards (live DB counts by status) + filterable applicant table.
- `/admissions/cycles`: Academic year cycle setup with open/close dates and `GH₵` application fee.
- `/admissions/applications/[id]`: Applicant review drawer, document viewer (signed URLs), decision modal, and one-click Enroll action.
- `/students`: Searchable/filterable student roster by campus, class, boarding status (`day`/`boarding`), and enrollment status.
- `/students/[id]`: Tabbed dossier (**Profile**, **Guardians & Act 843 Consents**, **Enrollment History**, **Documents**).
- `/students/promotions`: End-of-year batch class promotion & repetition workbench with capacity indicator.

---

## 7. Ghana & International Domain Business Logic

1. **SHS BECE & CSSPS Intake:** Supports optional 10-12 digit `bece_index_number` and `cssps_placement_code` for Senior High School admissions alongside international transfer transcripts.
2. **Auto-Generated Admission Numbers:** Deterministic school-prefix formatter (`{SCHOOL_CODE}/{YEAR}/{SEQ}`, e.g., `ARA/2026/0042`) protected against race conditions via atomic sequence/upsert.
3. **Act 843 Minor Consent Gate:** Students under 18 require `guardian_consents` (`core_processing` recorded at enrollment; `photo_media`, `health_nhis`, `external_messaging`, and `third_party_ai` default `false` until explicitly granted by a linked guardian).

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `admissions.cycle_updated`, `admissions.decision_recorded`, `admissions.applicant_enrolled`, `student.promoted`, `student.transferred`, `guardian.linked`, `privacy.consent_updated`.
- **Notifications:** `in_app` + configured Email/SMS alert to guardian when an admission offer is issued, enrollment completes, or consent is updated/revoked.

---

## 9. Edge Cases & Failure Modes

1. **Duplicate Applicant Detection:** Submitting an application matching an existing applicant's `(school_id, cycle_id, date_of_birth, guardian_phone_e164)` or `bece_index_number` returns `409 ERR_CONFLICT` unless explicitly flagged as a manual review override.
2. **Enrolling into a Full Class:** Target `classes.capacity` reached blocks enrollment (`409 ERR_CONFLICT`) unless `school_admin` or `principal_head` passes explicit `override_capacity: true` (logged to `audit_logs`).
3. **Unlinking Last Primary Fee-Payer Guardian:** Attempting to remove/deactivate the sole `is_primary_contact` or `is_fee_payer` guardian on an active student is rejected (`422 ERR_VALIDATION_FAILED`).
4. **Outgoing Transfer with Fee Arrears:** Initiating an outgoing transfer while unpaid invoices exist (Phase 4 integration) sets `clearance_status = 'blocked_arrears'` and warns the registrar.
5. **Minor Consent Revocation:** Revoking `photo_media` or `external_messaging` immediately sets `revoked_at = now()` and suppresses non-statutory gallery/WhatsApp outreach.
6. **Re-Enrolling Already Enrolled Application:** Concurrent clicks on `/enroll` are serialized via `Idempotency-Key` and `converted_student_id IS NULL` check, preventing duplicate student records.

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** Admission number generator, BECE/CSSPS validation, capacity check, and consent state machine.
- **DB/RLS Tests:** Cross-tenant isolation on all 5 new tables; parent isolation on `guardian_consents` and `student-documents`.
- **Integration & E2E Tests:** Full flow from creating an open cycle -> submitting application -> approving offer -> enrolling student -> linking guardian -> toggling Act 843 consent -> verifying `audit_logs` entries.
