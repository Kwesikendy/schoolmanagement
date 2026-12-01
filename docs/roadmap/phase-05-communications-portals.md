# Phase 5 Specification: Communications & Parent/Student Portal

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phase 1 (`notifications`, `notification_provider_configs`, `notification_deliveries`, `NotificationProvider`), Phase 2 (`guardian_students`), Phase 3 (`term_results`, `attendance_records`), Phase 4 (`invoices`, `receipts`).
- **Business Objectives:** Connect schools, parents, and students through multi-channel announcements (In-App, Email, Hubtel/Arkesel SMS, Meta WhatsApp), parent-teacher messaging threads, school calendars, homework assignments, and role-scoped self-service portals enforcing Act 843 opt-out preferences.

---

## 2. Database Schema Additions & Alterations

All 8 new tables carry `school_id`, UTC timestamps, and soft-delete columns (`deleted_at`, `deleted_by`):

1. **`notification_templates`:** `id`, `school_id`, `code varchar(40)`, `name varchar(120)`, `channel varchar(24)`, `subject_template text`, `body_template text NOT NULL`, `variables text[] DEFAULT '{}'`, `locale varchar(16) DEFAULT 'en-GH'`, `external_template_id varchar(120)` (Meta WhatsApp template ID). Partial unique `(school_id, code, channel) WHERE deleted_at IS NULL`.
2. **`announcements`:** `id`, `school_id`, `campus_id uuid NULL REFERENCES campuses(id)`, `target_audience varchar(24) CHECK (target_audience IN ('all','staff','parents','students','class','boarding'))`, `target_class_ids uuid[] DEFAULT '{}'`, `title varchar(200) NOT NULL`, `body text NOT NULL`, `channels text[] NOT NULL DEFAULT '{in_app}'`, `published_at timestamptz`, `created_by uuid REFERENCES profiles(id)`.
3. **`message_threads`:** `id`, `school_id`, `subject varchar(200) NOT NULL`, `student_id uuid NULL REFERENCES students(id)`, `created_by uuid REFERENCES profiles(id)`, `last_message_at timestamptz`.
4. **`thread_participants`:** `id`, `school_id`, `thread_id FK ON DELETE CASCADE`, `profile_id FK ON DELETE CASCADE`, `last_read_at timestamptz`. Partial unique `(school_id, thread_id, profile_id) WHERE deleted_at IS NULL`.
5. **`messages`:** `id`, `school_id`, `thread_id FK ON DELETE CASCADE`, `sender_profile_id FK`, `body text NOT NULL`, `attachment_asset_id uuid NULL REFERENCES file_assets(id)`.
6. **`school_events`:** `id`, `school_id`, `campus_id uuid NULL`, `academic_term_id uuid NULL REFERENCES academic_terms(id)`, `title varchar(160)`, `description text`, `starts_at timestamptz NOT NULL`, `ends_at timestamptz NOT NULL CHECK (ends_at >= starts_at)`, `audience varchar(24) DEFAULT 'all'`.
7. **`assignments`:** `id`, `school_id`, `class_subject_id uuid NOT NULL REFERENCES class_subjects(id)`, `title varchar(180) NOT NULL`, `instructions text NOT NULL`, `due_at timestamptz NOT NULL`, `attachment_asset_id uuid NULL REFERENCES file_assets(id)`, `published_by uuid REFERENCES profiles(id)`.
8. **`communication_preferences`:** `id`, `school_id`, `profile_id FK`, `allow_email boolean DEFAULT true`, `allow_sms boolean DEFAULT true`, `allow_whatsapp boolean DEFAULT true`, `allow_push boolean DEFAULT true`, `opted_out_marketing_at timestamptz`. Partial unique `(school_id, profile_id) WHERE deleted_at IS NULL`.

---

## 3. RLS Policies & Storage Bucket Usage

- **`parent_guardian` Scope:** Can `SELECT` only `announcements` targeting `'all'`/`'parents'`/`'boarding'` (matching ward's status or class), `message_threads`/`messages` where they are in `thread_participants`, `assignments` for their wards' classes, and their own `communication_preferences`.
- **`student` Scope:** Can `SELECT` only student/class-targeted announcements, `school_events`, and `assignments` for their `current_class_id`.
- **Storage:** Assignment handouts and announcement attachments use `exports-reports` / `student-documents` scoped by `{school_id}/...` and served via signed URLs.

---

## 4. RBAC Permissions & Role Assignments

- `communications.send`: `school_owner`, `school_admin`, `principal_head`, `bursar_accountant`, `registrar_admissions`, `class_teacher`.
- `communications.templates.manage`: `school_owner`, `school_admin`.
- `portal.parent.access`: `parent_guardian` (and `school_owner` for preview/admin support).
- `portal.student.access`: `student` (and `school_owner`).

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

- `GET/POST /api/v1/communications/templates` (`communications.templates.manage`)
- `GET/POST /api/v1/communications/announcements` (`communications.send` on POST; `Idempotency-Key` required)
- `GET/POST /api/v1/communications/threads` & `POST /api/v1/communications/threads/:id/messages` (delta-sync supported)
- `GET/POST /api/v1/communications/events` & `GET/PATCH /api/v1/communications/preferences`
- `GET /api/v1/portal/wards` (`portal.parent.access`), `GET /api/v1/portal/wards/:studentId/summary` (attendance, published results, invoice balance)
- `GET/POST /api/v1/portal/assignments` (teachers publish; students/parents read scoped by class).

---

## 6. Web App UI Routes & Component Architecture

- `/communications/announcements`: Compose broadcast with audience selector, channel toggles (showing live `READY` vs `NOT_CONFIGURED` badges), and delivery logs.
- `/communications/templates`: Variable-interpolated template editor (`{{student_name}}`, `{{balance_due}}`).
- `/communications/messages`: Two-pane parent-teacher inbox.
- `/communications/calendar`: Term calendar and school events view.
- `/portal/parent`: Ward switcher card showing live attendance percentage, latest published term average, and `GH₵` fee balance.
- `/portal/student` & `/portal/assignments`: Student timetable, upcoming homework, and published results.

---

## 7. Ghana & International Domain Business Logic

1. **Ghana SMS Sender ID & Segment Estimation:** Hubtel and Arkesel SMS payloads validate alphanumeric Sender IDs (`<= 11` chars) and compute GSM-7 (`160` chars/segment) vs UCS-2 (`70` chars/segment) segment warnings before dispatch.
2. **Meta WhatsApp Approved Templates:** External WhatsApp notifications require `external_template_id` mapping to pre-approved utility templates.
3. **Act 843 Section 40 Opt-Out Enforcement:** Non-statutory/promotional broadcasts automatically skip recipients whose `communication_preferences` opt out of SMS/WhatsApp/Email, while recording an audit trail.

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `communications.announcement_published`, `communications.template_updated`, `privacy.communication_preferences_updated`.
- **Notifications:** Multi-channel dispatch via `NotificationProviderRegistry`; `in_app` always writes to `notifications`, while unconfigured external channels log `failed_not_configured` in `notification_deliveries`.

---

## 9. Edge Cases & Failure Modes

1. **Unconfigured External Channels:** Broadcasting an announcement to `['in_app', 'sms']` when SMS credentials are empty succeeds for `in_app` and records `failed_not_configured` in `notification_deliveries` for `sms` without fabricating SMS delivery.
2. **Bulk Fan-Out Idempotency:** Dispatching to 1,500 parents uses deterministic per-recipient `idempotency_key` (`{announcement_id}:{recipient_id}:{channel}`) so job retries never double-text parents.
3. **Unauthorized Ward Access:** Parent A requesting `/api/v1/portal/wards/{parentB_student_id}/summary` returns `403 ERR_FORBIDDEN` (or `404 ERR_NOT_FOUND`).
4. **Stored XSS in Announcements/Messages:** HTML/script tags in announcement or thread bodies are sanitized/escaped before storage and rendering.
5. **Opted-Out Recipient:** Promotional announcement targeting a parent with `allow_sms = false` skips SMS delivery cleanly and logs the suppression reason.
6. **Thread Non-Participant Access:** Authenticated user attempting to post to a `message_threads` ID they are not part of is rejected by RLS (`403`/`404`).

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** GSM-7/UCS-2 SMS segment calculator, template variable renderer, Act 843 opt-out filter.
- **DB/RLS Tests:** Verify Parent A cannot read Parent B's `message_threads` or unlinked ward summary; Student A cannot read Student B's class assignments if unenrolled.
- **Integration & E2E Tests:** Publish announcement with SMS unconfigured -> verify `in_app` appears in parent bell popover while `notification_deliveries` records `failed_not_configured` -> parent opens `/portal/parent` and views linked ward summary.
