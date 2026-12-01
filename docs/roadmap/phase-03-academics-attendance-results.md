# Phase 3 Specification: Academics, Attendance, Timetable & Assessments

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phase 1 (`academic_years`, `academic_terms`, `departments`, `classes`, `staff`), Phase 2 (`students`, `student_enrollments`).
- **Business Objectives:** Deliver subject allocation, clash-free timetabling, daily/period/boarding attendance tracking, configurable NaCCA/GES SBA + Exam weighting, WAEC/Cambridge/IB grading scales, Principal approval locks, and signed report card PDF generation.

---

## 2. Database Schema Additions & Alterations

All 10 new tables carry `id uuid PK`, `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, `created_at`, `updated_at`, `deleted_at`, and `deleted_by`.

1. **`subjects`:** `id`, `school_id`, `department_id FK NULL`, `code varchar(24)`, `name varchar(120)`, `curriculum_level` CHECK `('KG','PRIMARY','JHS','SHS','IGCSE','IB','CUSTOM')`, `is_elective boolean DEFAULT false`. Partial unique `(school_id, code) WHERE deleted_at IS NULL`.
2. **`class_subjects`:** `id`, `school_id`, `class_id FK`, `subject_id FK`, `academic_year_id FK`, `teacher_staff_id uuid NULL REFERENCES staff(id)`. Partial unique `(school_id, class_id, subject_id, academic_year_id) WHERE deleted_at IS NULL`.
3. **`timetables`:** `id`, `school_id`, `academic_term_id FK`, `class_id FK`, `subject_id FK`, `teacher_staff_id FK`, `day_of_week smallint CHECK (day_of_week BETWEEN 1 AND 7)`, `start_time time NOT NULL`, `end_time time NOT NULL CHECK (end_time > start_time)`, `room_name varchar(60)`.
4. **`attendance_sessions`:** `id`, `school_id`, `academic_term_id FK`, `class_id FK`, `subject_id uuid NULL REFERENCES subjects(id)`, `session_date date NOT NULL`, `session_type varchar(24) CHECK (session_type IN ('daily_homeroom','subject_period','boarding_rollcall'))`, `marked_by_staff_id uuid REFERENCES staff(id)`, `finalized_at timestamptz`. Partial unique `(school_id, class_id, COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid), session_date, session_type) WHERE deleted_at IS NULL`.
5. **`attendance_records`:** `id`, `school_id`, `session_id uuid REFERENCES attendance_sessions(id) ON DELETE CASCADE`, `student_id uuid REFERENCES students(id) ON DELETE CASCADE`, `status varchar(16) CHECK (status IN ('present','absent','late','excused'))`, `remarks text`. Partial unique `(school_id, session_id, student_id) WHERE deleted_at IS NULL`.
6. **`grading_scales`:** `id`, `school_id`, `name varchar(80)`, `curriculum_framework varchar(24)`, `is_default boolean DEFAULT false`.
7. **`grading_scale_bands`:** `id`, `school_id`, `grading_scale_id FK ON DELETE CASCADE`, `min_score NUMERIC(5,2) NOT NULL`, `max_score NUMERIC(5,2) NOT NULL CHECK (max_score >= min_score)`, `grade_label varchar(12) NOT NULL`, `grade_point NUMERIC(4,2)`, `remark varchar(60) NOT NULL`.
8. **`assessments`:** `id`, `school_id`, `academic_term_id FK`, `class_subject_id FK`, `grading_scale_id FK`, `title varchar(120)`, `category varchar(24) CHECK (category IN ('sba_classwork','sba_project','midterm','end_of_term_exam','mock_exam'))`, `max_score NUMERIC(6,2) CHECK (max_score > 0)`, `weight_percent NUMERIC(5,2) CHECK (weight_percent > 0 AND weight_percent <= 100)`, `is_locked boolean DEFAULT false`.
9. **`student_scores`:** `id`, `school_id`, `assessment_id FK ON DELETE CASCADE`, `student_id FK ON DELETE CASCADE`, `raw_score NUMERIC(6,2) CHECK (raw_score >= 0)`, `weighted_score NUMERIC(6,2) CHECK (weighted_score >= 0)`, `entered_by uuid REFERENCES profiles(id)`. Partial unique `(school_id, assessment_id, student_id) WHERE deleted_at IS NULL`.
10. **`term_results`:** `id`, `school_id`, `academic_term_id FK`, `student_id FK`, `class_id FK`, `total_score NUMERIC(7,2)`, `average_score NUMERIC(5,2)`, `class_position integer`, `attendance_days_present integer`, `attendance_days_total integer`, `class_teacher_remark text`, `principal_remark text`, `approval_status varchar(16) DEFAULT 'draft' CHECK (approval_status IN ('draft','submitted','approved','published'))`, `approved_by uuid REFERENCES profiles(id)`, `approved_at timestamptz`, `published_at timestamptz`, `report_card_asset_id uuid NULL REFERENCES file_assets(id)`. Partial unique `(school_id, academic_term_id, student_id) WHERE deleted_at IS NULL`.

---

## 3. RLS Policies & Storage Bucket Usage

- **Teacher Assignment Isolation:** `teacher` and `class_teacher` can `SELECT`/`INSERT`/`UPDATE` `attendance_records` and `student_scores` ONLY when their `staff.id` matches `class_subjects.teacher_staff_id` or `classes.class_teacher_staff_id` for the target class/subject.
- **Publication Gate for Families:** `parent_guardian` (via `app_is_guardian_of`) and `student` (`profile_id = auth.uid()`) can `SELECT` `term_results` **ONLY** when `approval_status = 'published'`. Draft/submitted/approved-unpublished results remain invisible to families at the PostgreSQL RLS layer.
- **Private Storage (`exports-reports`):** Compiled PDF report cards stored at `{school_id}/export/{term_id}/{student_id}_report_card.pdf` and accessed via 60s-300s signed URLs.

---

## 4. RBAC Permissions & Role Assignments

- `academics.view`: Academic staff, `registrar_admissions`, `student`.
- `academics.setup.manage`: `school_owner`, `school_admin`, `principal_head`.
- `academics.timetables.manage`: `school_owner`, `school_admin`, `principal_head`.
- `attendance.view`: `school_owner`, `school_admin`, `principal_head`, `teacher`, `class_teacher`, `hostel_warden`, `parent_guardian`, `student`.
- `attendance.mark`: `school_owner`, `school_admin`, `principal_head`, `teacher`, `class_teacher`, `hostel_warden`.
- `results.view`: `school_owner`, `school_admin`, `principal_head`, `registrar_admissions`, `teacher`, `class_teacher`, `parent_guardian`, `student`.
- `results.enter`: `school_owner`, `school_admin`, `principal_head`, `teacher`, `class_teacher`.
- `results.approve` & `results.publish`: `school_owner`, `principal_head` (and `school_admin` only if explicitly delegated).

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

- `GET/POST /api/v1/academics/subjects`, `/api/v1/academics/class-subjects`, `/api/v1/academics/timetables` (`updated_since` delta-sync for offline timetables)
- `GET/POST /api/v1/attendance/sessions` & `POST /api/v1/attendance/sessions/:id/records` (idempotent batch upsert for offline mobile attendance marking)
- `GET/POST /api/v1/academics/grading-scales`, `/api/v1/academics/assessments`
- `POST /api/v1/results/scores` (batch score entry with `Idempotency-Key`), `POST /api/v1/results/compile`, `POST /api/v1/results/approve`, `POST /api/v1/results/publish`
- `GET /api/v1/results/report-cards/:studentId?term_id=...` (returns signed download URL from `exports-reports`).

---

## 6. Web App UI Routes & Component Architecture

- `/academics/subjects`: Subject catalog & teacher-to-class-subject assignment grid.
- `/academics/timetables`: Weekly schedule builder with real-time teacher/room clash badges.
- `/attendance`: Daily homeroom & subject period roll-call checklist with present/absent/late/excused pills.
- `/results/assessments`: SBA + Exam weight configurator (live 100% sum validation indicator).
- `/results/gradebook`: Keyboard-friendly tabular score entry with `tabular-nums` and auto-computed weighted totals.
- `/results/approvals`: Principal/Headmaster review queue to approve or return class results, then publish.
- `/results/report-cards`: Printable/downloadable term report card viewer.

---

## 7. Ghana & International Domain Business Logic

1. **NaCCA / GES Continuous Assessment (SBA):** Supports configurable **30% SBA + 70% Exam** (or 40/60) weighting across `sba_classwork`, `sba_project`, `midterm`, and `end_of_term_exam`, enforced to total `100.00%` before term compilation.
2. **Grading Scale Presets:** Pre-configured templates for **WAEC WASSCE** (`A1`..`F9`), **BECE** (`1`..`9` aggregate), **Cambridge IGCSE/A-Level** (`A*`..`G`), and **IB** (`1`..`7`).
3. **Timetable Clash Detection:** Prevents overlapping `(teacher_staff_id, day_of_week, start_time..end_time)` or `(room_name, day_of_week, start_time..end_time)` within the same `academic_term_id`.

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `academics.timetable_updated`, `attendance.session_finalized`, `results.scores_entered`, `results.term_approved`, `results.term_published`, `results.lock_overridden`.
- **Notifications:** Automated `in_app` + Email/SMS alert to guardian when a student is marked `absent` (configurable) and when `term_results` are published.

---

## 9. Edge Cases & Failure Modes

1. **Score Out of Bounds:** Submitting `raw_score < 0` or `raw_score > assessment.max_score` is rejected (`422 ERR_VALIDATION_FAILED`).
2. **Post-Approval Mutation Lock:** Editing `student_scores` after `term_results.approval_status IN ('approved','published')` fails (`409 ERR_CONFLICT`) unless `principal_head` performs an audited unlock action.
3. **Timetable Double-Booking:** Assigning a teacher or room to overlapping time slots returns `409 ERR_CONFLICT` detailing the conflicting class.
4. **SBA Weighting != 100%:** Compiling term results when active assessments for a `class_subject` do not sum to `100.00` returns `422 ERR_VALIDATION_FAILED`.
5. **Mid-Term Class Transfer:** Moving a student to another stream retains historical `student_scores` tied to the assessment while associating `term_results` with the closing class.
6. **Offline Attendance Replay:** Mobile client syncing queued attendance twice with the same `Idempotency-Key` or `(session_id, student_id)` performs a clean idempotent upsert without duplicate records.

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** NaCCA 30/70 weighted score calculator, WASSCE/BECE band mapper, class position tie-handling, timetable overlap detector.
- **DB/RLS Tests:** Verify Teacher A cannot mark/read Teacher B's unassigned class; Parent A cannot read unpublished (`draft`/`approved`) `term_results`.
- **Integration & E2E Tests:** Create assessments summing to 100%, enter scores, compile results, verify parent sees nothing before publish, approve & publish as Principal, then verify parent downloads report card via signed URL.
