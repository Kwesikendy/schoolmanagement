# Phase 9 Specification: Flutter Mobile Apps & International Multi-Campus Scaling

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phases 1-8 `/api/v1/*` REST endpoints, `@school360/api-contracts`, `FCM` push notification adapter (`packages/integrations`).
- **Business Objectives:** Deliver the production Flutter Android & iOS mobile applications (`apps/mobile`, introduced in Phase 9 and NOT scaffolded in Phase 1) with encrypted offline-first Drift/SQLite sync, FCM push deep links, multi-campus executive consolidation, multi-currency FX reporting (`GHS`, `XOF`, `NGN`, `USD`, `GBP`, `EUR`), and multi-language localization (`en-GH`, `en-GB`, `en-US`, `fr`, `ar` RTL).

---

## 2. Database Schema Additions & Alterations

All 4 new tables follow strict `school_id` / `platform_org_id` scoping and UTC timestamps:

1. **`mobile_devices`:** `id`, `school_id uuid NULL REFERENCES schools(id)`, `profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`, `platform varchar(16) CHECK (platform IN ('android','ios'))`, `device_id varchar(128) NOT NULL`, `fcm_token text NOT NULL`, `app_version varchar(32)`, `last_seen_at timestamptz NOT NULL DEFAULT now()`, `revoked_at timestamptz`, `created_at`, `updated_at`. Partial unique `(profile_id, device_id) WHERE revoked_at IS NULL`.
2. **`sync_checkpoints`:** `id`, `school_id uuid NOT NULL REFERENCES schools(id)`, `profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`, `device_id varchar(128) NOT NULL`, `entity_scope varchar(64) NOT NULL`, `last_synced_at timestamptz NOT NULL`, `cursor_token text`, `created_at`, `updated_at`. Unique `(school_id, profile_id, device_id, entity_scope)`.
3. **`exchange_rates`:** `id`, `platform_org_id uuid REFERENCES platform_organizations(id)`, `school_id uuid NULL REFERENCES schools(id)`, `base_currency CHAR(3) NOT NULL`, `quote_currency CHAR(3) NOT NULL`, `rate NUMERIC(14,6) NOT NULL CHECK (rate > 0)`, `effective_date date NOT NULL`, `source varchar(40) NOT NULL`, `created_at`, `updated_at`. Partial unique `(COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid), base_currency, quote_currency, effective_date)`.
4. **`campus_consolidation_views`:** Materialized/cached reporting summary table (`id`, `platform_org_id`, `school_id`, `campus_id`, `period_key`, `reporting_currency CHAR(3)`, `total_students integer`, `total_revenue_converted NUMERIC(14,2)`, `total_arrears_converted NUMERIC(14,2)`, `refreshed_at timestamptz`).

---

## 3. RLS Policies & Storage Bucket Usage

- **`mobile_devices` & `sync_checkpoints`:** Strictly owned by `profile_id = auth.uid()` (plus verified active `school_id` on `sync_checkpoints`). Devices never query PostgreSQL directly; all mobile traffic flows through `/api/v1/*` with `Authorization: Bearer <jwt>` and `X-Active-School-Id`.
- **Token Revocation Enforcement:** Suspending a user's `profiles.account_status` or `school_memberships.status` immediately revokes/ignores associated `mobile_devices` tokens for that school so push notifications stop immediately.
- **Consolidation Isolation:** Executive consolidation queries only schools belonging to the same `platform_org_id` / owner network where the caller holds verified membership.

---

## 4. RBAC Permissions & Role Assignments

- Mobile clients inherit all existing role permissions (`portal.parent.access`, `portal.student.access`, `attendance.mark`, `results.enter`, `transport.manage`, `finance.view`).
- **Phase 9 Extension Keys (added in Phase 9 migration):**
  - `mobile.sync`: Granted to all active mobile-eligible school roles (`parent_guardian`, `student`, `teacher`, `class_teacher`, `transport_officer`, `hostel_warden`, `principal_head`, `school_admin`, `school_owner`).
  - `consolidation.view`: `platform_super_admin`, `school_owner` (multi-campus networks).
  - `currency.manage`: `platform_super_admin`, `school_owner`, `bursar_accountant`.

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

- `POST /api/v1/mobile/devices/register` & `DELETE /api/v1/mobile/devices/:id`
- `GET /api/v1/sync/delta?entities=students,timetables,attendance,invoices&updated_since=<ISO>&include_deleted=true`: Compressed delta pull returning modified + soft-deleted (`deleted_at`) rows per entity and `sync_checkpoints` high-water mark.
- `POST /api/v1/sync/batch`: Processes offline mutation queue (`attendance_records`, `student_scores`, `transport_trip_logs`) with per-item `Idempotency-Key` and optimistic `expected_updated_at` conflict reporting (`207`-style structured per-item results inside `ApiSuccess`).
- `GET /api/v1/consolidation/overview?reporting_currency=GHS` & `GET/POST /api/v1/currencies/rates`.

---

## 6. Web App UI Routes & Flutter App Architecture

### Web App Routes (`apps/web`)
- `/consolidation`: Multi-campus and multi-school executive dashboard converting child-campus financials into a unified reporting currency (`GHS` or `USD`).
- `/settings/localization`: Language pack selector (`en-GH`, `en-GB`, `en-US`, `fr`, `ar`), timezone, and FX rate management.

### Flutter Mobile App (`apps/mobile` - Introduced in Phase 9 Only)
- Clean Feature-First architecture consuming `/api/v1/*` contracts documented in `docs/API.md`:
  - **Encrypted Local DB:** Drift / SQLite with SQLCipher keyed via platform Keychain / Keystore.
  - **Offline Sync Engine:** Background delta pull + FIFO mutation outbox with conflict resolution UI.
  - **Security:** Biometric / PIN app lock, automatic local cache wipe on `403 ERR_TENANT_ACCESS_DENIED` or `403 ERR_ACCOUNT_SUSPENDED`.
  - **Role-Adaptive Workspaces:** Parent/Student Portal, Teacher Attendance & Gradebook, Bus Attendant Pickup Scanner.

---

## 7. Ghana & International Domain Business Logic

1. **Peri-Urban & Rural Connectivity Tolerance:** Delta sync compresses payloads, paginates cursors cleanly, and queues teacher attendance and school bus trip logs offline for seamless sync when 3G/4G returns.
2. **Regional West African & Global Expansion:** Supports `XOF` (CFA Franc for Francophone neighbors like Cote d'Ivoire, Togo, Burkina Faso), `NGN`, `KES`, `ZAR`, `USD`, `GBP`, and `EUR` with `NUMERIC(14,6)` exchange rates.
3. **Localization & RTL:** Full French (`fr`) and Arabic (`ar` with RTL layout mirroring) ARB bundles alongside `en-GH` / `en-GB` / `en-US`.

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `mobile.device_registered`, `mobile.device_revoked`, `mobile.sync_batch_conflict`, `currency.rate_updated`, `consolidation.viewed`.
- **Notifications:** FCM push notifications (`NotificationProvider`) carry deep-link payloads (`route`, `school_id`, `resource_id`) triggering automatic school context switch check before opening the screen.

---

## 9. Edge Cases & Failure Modes

1. **Partial Batch Conflict in `/sync/batch`:** One stale record (`409 ERR_STALE_VERSION`) inside a 50-item offline batch returns per-item conflict details without rolling back the 49 valid items.
2. **Tampered `X-Active-School-Id` from Mobile:** Sending a non-member `school_id` returns `403 ERR_TENANT_ACCESS_DENIED`, logs `security.tenant_tampering_attempt`, and instructs the Flutter client to purge unauthorized local cache.
3. **Suspended Membership Stops Push:** Suspending a parent or teacher immediately suppresses FCM push dispatches for that school and rejects subsequent `/sync/delta` calls (`403 ERR_ACCOUNT_SUSPENDED`).
4. **Missing Exchange Rate:** Consolidating a `USD` campus into `GHS` without an effective FX rate warns explicitly (`missing_fx_rates[]`) instead of silently treating `1 USD = 1 GHS`.
5. **Unconfigured FCM Credentials:** Sending push notifications when `FCM_*` env vars are absent records `failed_not_configured` cleanly without crashing the dispatch pipeline.
6. **Multi-School Push Deep Link:** Clicking a notification for School B while the mobile app is currently viewing School A triggers `POST /api/v1/auth/switch-school` (or `X-Active-School-Id` switch) before loading the target screen.

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** FX conversion math (`NUMERIC(14,6)`), `/sync/batch` partial conflict aggregator, delta-sync cursor encoding, RTL/locale fallback rules.
- **DB/RLS Tests:** Verify User A cannot revoke or read User B's `mobile_devices` or `sync_checkpoints`.
- **Integration & E2E Tests:** Register device -> pull delta with `updated_since` -> soft-delete a student and verify `include_deleted=true` returns `deleted_at` -> submit `/sync/batch` with one stale item + one valid item -> verify suspended user stops receiving FCM pushes and gets `403`.
