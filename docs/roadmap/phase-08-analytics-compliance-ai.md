# Phase 8 Specification: Analytics, Compliance & Privacy-Gated AI/Automation

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phases 1-7 data models, `exports-reports` private bucket, immutable `audit_logs`.
- **Business Objectives:** Deliver executive KPI analytics and early-warning dropout/arrears alerts, Ministry of Education / GES EMIS annual census exports, formal Ghana Act 843 Subject Access Request (SAR) 30-day workflows, automated PII retention/anonymization jobs, rule-based school automations, and strictly PII-redacted AI insights.

---

## 2. Database Schema Additions & Alterations

All 7 new tables include `school_id`, UTC timestamps, and tenant isolation:

1. **`analytics_snapshots`:** `id`, `school_id`, `campus_id uuid NULL`, `metric_key varchar(64)`, `period_key varchar(32)`, `payload jsonb NOT NULL`, `computed_at timestamptz NOT NULL DEFAULT now()`.
2. **`compliance_exports`:** `id`, `school_id`, `export_type varchar(32) CHECK (export_type IN ('ges_emis_census','waec_registration','financial_audit','attendance_summary'))`, `academic_year_id FK NULL`, `status varchar(20) CHECK (status IN ('queued','processing','completed','failed'))`, `file_asset_id uuid NULL REFERENCES file_assets(id)`, `requested_by uuid REFERENCES profiles(id)`, `created_at`, `updated_at`.
3. **`sar_requests`:** `id`, `school_id`, `subject_profile_id uuid REFERENCES profiles(id)`, `subject_type varchar(16) CHECK (subject_type IN ('student','guardian','staff'))`, `request_type varchar(24) CHECK (request_type IN ('access_export','rectification','erasure_anonymize','objection'))`, `status varchar(24) DEFAULT 'submitted' CHECK (status IN ('submitted','identity_verified','processing','fulfilled','rejected'))`, `due_at timestamptz NOT NULL` (default `now() + interval '30 days'`), `fulfilled_at timestamptz`, `export_asset_id uuid NULL REFERENCES file_assets(id)`, `handled_by uuid REFERENCES profiles(id)`, `notes text`, `created_at`, `updated_at`.
4. **`retention_policies`:** `id`, `school_id`, `entity_type varchar(40)`, `retention_days integer CHECK (retention_days >= 30)`, `is_active boolean DEFAULT true`, `created_at`, `updated_at`. Partial unique `(school_id, entity_type)`.
5. **`retention_execution_logs`:** `id`, `school_id`, `entity_type varchar(40)`, `dry_run boolean NOT NULL`, `records_anonymized_count integer NOT NULL DEFAULT 0`, `executed_by uuid REFERENCES profiles(id)`, `executed_at timestamptz NOT NULL DEFAULT now()`.
6. **`automation_rules`:** `id`, `school_id`, `name varchar(120)`, `trigger_event varchar(80)`, `condition_json jsonb NOT NULL`, `action_type varchar(40)`, `is_enabled boolean DEFAULT false`, `created_at`, `updated_at`, `deleted_at`, `deleted_by`.
7. **`ai_interaction_logs`:** `id`, `school_id`, `actor_id uuid REFERENCES profiles(id)`, `feature_key varchar(64)`, `pii_redacted boolean NOT NULL DEFAULT true CHECK (pii_redacted = true)`, `provider_key varchar(40)`, `token_usage integer DEFAULT 0`, `created_at timestamptz NOT NULL DEFAULT now()`.

---

## 3. RLS Policies & Storage Bucket Usage

- **Compliance & SAR Isolation:** `sar_requests`, `retention_policies`, `retention_execution_logs`, and `compliance_exports` are restricted to `school_owner`, `school_admin`, and `platform_super_admin` (with `privacy.sar.manage` / `reports.export`).
- **Private Storage (`exports-reports`):** EMIS CSV/XLSX packages and fulfilled SAR ZIP/PDF exports are written exclusively to `{school_id}/export/{export_id}/{uuid}_{filename}` with `public = false` and distributed via 60s-300s signed URLs.

---

## 4. RBAC Permissions & Role Assignments

- `analytics.view`: `school_owner`, `school_admin`, `principal_head`, `bursar_accountant`.
- `reports.export`: `school_owner`, `school_admin`, `principal_head`, `bursar_accountant`.
- `privacy.sar.manage`: `school_owner`, `school_admin`, `platform_super_admin`.
- `automations.manage`: `school_owner`, `school_admin`.
- *(Optional Phase 8 sub-permissions `privacy.retention.manage` and `ai.assistant.use` may be seeded for granular delegation.)*

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

- `GET /api/v1/analytics/overview` & `GET /api/v1/analytics/risk-alerts` (attendance drop + fee arrears early warnings)
- `POST /api/v1/compliance/emis-export` (`reports.export`, `Idempotency-Key`)
- `GET/POST /api/v1/privacy/sar-requests`, `POST /api/v1/privacy/sar-requests/:id/fulfill` (`privacy.sar.manage`)
- `POST /api/v1/privacy/retention/dry-run` & `POST /api/v1/privacy/retention/execute`
- `GET/POST /api/v1/automations/rules`
- `POST /api/v1/ai/draft-insights` (server-side PII redaction + explicit `503 ERR_PROVIDER_NOT_CONFIGURED` if unconfigured).

---

## 6. Web App UI Routes & Component Architecture

- `/analytics`: Multi-term enrollment, attendance, academic pass-rate, and fee collection charts + early-warning student risk table.
- `/compliance/emis`: GES EMIS census generator & historical signed-download archive.
- `/privacy/sar`: Act 843 SAR intake tracker with 30-day SLA countdown badges and one-click SAR export packager.
- `/privacy/retention`: Retention policy configurator with mandatory Dry-Run preview before PII anonymization execution.
- `/automations`: Trigger-condition-action rule builder (disabled by default until explicitly enabled).

---

## 7. Ghana & International Domain Business Logic

1. **GES EMIS Annual Census Export:** Aggregates live enrollment counts by grade level, gender, age band, boarding status, and qualified/NTC-licensed teacher counts matching Ghana Ministry of Education EMIS schemas.
2. **Act 843 SAR & 7-Year GRA Conflict Resolution:** Fulfilling an erasure/anonymization SAR scrubs PII (`first_name = 'Anonymized'`, `phone_e164 = NULL`, `ghana_card_masked = NULL`, sets `anonymized_at`) while preserving 7-year financial ledger sums and foreign-key integrity.
3. **AI PII-Redaction Guardrail:** Before any external LLM request is issued, a deterministic server-side redactor replaces student/staff names, Ghana Cards, NHIS, phones, and emails with opaque tokens (`[STUDENT_1]`) and enforces `third_party_ai` consent + `pii_redacted = true` constraint.

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `compliance.emis_exported`, `privacy.sar_created`, `privacy.sar_fulfilled`, `privacy.retention_executed`, `automations.rule_toggled`, `ai.insight_requested`.
- **Notifications:** `in_app` SLA alert when a SAR request approaches 7 days before its 30-day deadline; `in_app` completion notice when async EMIS/SAR exports finish.

---

## 9. Edge Cases & Failure Modes

1. **Anonymizing Student with Active Statutory Financial Hold:** Retention/erasure jobs skip students with unsettled current-term invoices or within the 7-year GRA retention window and report them in `skipped_statutory_hold`.
2. **Cross-Tenant SAR Request:** Attempting to file or fulfill a SAR targeting a `subject_profile_id` outside `ctx.schoolId` fails (`403 ERR_TENANT_ACCESS_DENIED`).
3. **Unconfigured AI Provider:** Calling `/api/v1/ai/draft-insights` without AI API credentials throws `ProviderNotConfiguredError` (`503 ERR_PROVIDER_NOT_CONFIGURED`) without fabricating fake insights.
4. **PII Leak Attempt in AI Prompt:** Unit/integration guards verify no raw `ghana_card_masked`, `email`, or `phone_e164` leaves the server to an AI adapter.
5. **SAR Export Link Expiry:** Signed URLs for SAR exports expire in <= 300 seconds and cannot be accessed by unauthorized roles.
6. **Accidental Mass Retention Wipe:** `retention/execute` requires a recent `dry_run` token and rejects `retention_days < 30`.

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** PII redactor for AI prompts, EMIS aggregation calculator, 30-day SLA calculator, retention dry-run filter.
- **DB/RLS Tests:** Verify `ai_interaction_logs` rejects `pii_redacted = false`; verify cross-tenant SAR isolation and `exports-reports` RLS.
- **Integration & E2E Tests:** Submit SAR request -> verify 30-day `due_at` -> fulfill SAR -> verify signed download URL in `exports-reports` -> run retention dry-run -> verify unconfigured AI returns `503`.
