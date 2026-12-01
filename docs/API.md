# REST API Specification (`/api/v1/*` - Web BFF & Flutter Mobile Contracts)

**Base Path:** `/api/v1`  
**Transport:** HTTPS (TLS 1.2+), UTF-8 JSON  
**Wire Naming Convention:** `snake_case` JSON properties (matching `@school360/api-contracts` and `@school360/validation`)  
**Flutter Readiness:** All endpoints are stateless and mobile-consumable. No Flutter application code is scaffolded in Phase 1; Phase 9 builds the Flutter client against these exact contracts.

---

## 1. Authentication & Dual-Client Transport

| Client Type | Authentication Mechanism | Tenant Selection Mechanism | CSRF Defense |
|---|---|---|---|
| **Next.js Web App** | `@supabase/ssr` `HttpOnly` auth cookies | `HttpOnly; SameSite=Lax; Path=/` cookie `mm_active_school_id` | Origin/Host validation on mutations |
| **Flutter Mobile / API** | `Authorization: Bearer <supabase_access_jwt>` | `X-Active-School-Id: <school_uuid>` header | N/A (Bearer token transport) |

In both modes, the backend calls `await supabase.auth.getUser()` (never trusting `getSession()` alone) and verifies `profiles.account_status === 'active'` and `school_memberships.status === 'active'`.

---

## 2. Standard Request Headers

| Header | Required | Values / Format | Purpose |
|---|---|---|---|
| `Authorization` | Mobile / API | `Bearer <jwt>` | Supabase Access Token when cookies are not used |
| `X-Active-School-Id` | Tenant API routes | UUIDv4 | Explicit active school selection for multi-school users |
| `X-Request-Id` | Optional (echoed) | UUIDv4 | End-to-end correlation ID in responses and `audit_logs` |
| `X-Client-Platform` | Optional | `web` \| `flutter_android` \| `flutter_ios` | Client telemetry and platform analytics |
| `X-Client-Version` | Optional | SemVer (`1.0.0`) | Mobile client compatibility diagnostics |
| `Idempotency-Key` | Required on sensitive POSTs | UUIDv4 | Mandatory on invitations, payment init, batch sync, and sends |

### Zero-Trust Tenant Header & Payload Rule

The server **never** trusts `school_id` supplied in JSON request bodies or URL query parameters to elevate or switch tenant access. If a body or query parameter includes a `school_id` that differs from the server-resolved `ctx.schoolId` (or targets a school without an active membership), the API immediately rejects the request with `403 ERR_TENANT_ACCESS_DENIED` and writes an immutable `security.tenant_tampering_attempt` record to `audit_logs`.

---

## 3. Response Envelopes & Canonical Error Codes

### Success Envelope (`ApiSuccess<T>`)

```json
{
  "success": true,
  "data": {},
  "meta": {
    "request_id": "2c8d3f22-7e94-4f9e-b1c9-0987654321ab",
    "timestamp": "2026-12-01T14:00:00.000Z",
    "pagination": {
      "mode": "cursor",
      "limit": 25,
      "next_cursor": "eyJ1cGRhdGVkX2F0IjoiMjAyNi0xMi0wMVQxNDowMDowMFoiLCJpZCI6IjAwMDAifQ==",
      "has_more": true,
      "total_count": 142
    }
  }
}
```

### Error Envelope (`ApiError`)

```json
{
  "success": false,
  "error": {
    "code": "ERR_VALIDATION_FAILED",
    "message": "Validation failed",
    "details": [
      {
        "field": "branding.primary_color",
        "reason": "Must be a 6-digit hex color (e.g. #0F172A)"
      }
    ],
    "request_id": "2c8d3f22-7e94-4f9e-b1c9-0987654321ab"
  }
}
```

### Canonical Error Code Registry

| HTTP Status | Error Code | Trigger Condition |
|---|---|---|
| `400` | `ERR_BAD_REQUEST` | Malformed JSON or structurally invalid request |
| `400` | `ERR_INVALID_HEADER` | Invalid `X-Active-School-Id` UUID or malformed `Idempotency-Key` |
| `400` / `422` | `ERR_VALIDATION_FAILED` | Zod schema validation failure (`details[]` lists offending fields) |
| `401` | `ERR_UNAUTHORIZED` | Missing or invalid Supabase user session / Bearer JWT |
| `401` | `ERR_TOKEN_EXPIRED` | Expired access JWT |
| `403` | `ERR_FORBIDDEN` | Authenticated user lacks required `PermissionKey` |
| `403` | `ERR_TENANT_ACCESS_DENIED` | Non-member school access or client `school_id` tampering |
| `403` | `ERR_ACCOUNT_SUSPENDED` | User profile, school membership, or school status is suspended |
| `404` | `ERR_NOT_FOUND` | Resource does not exist within active tenant scope |
| `409` | `ERR_CONFLICT` | Uniqueness collision (e.g., duplicate campus code or pending invite) |
| `409` | `ERR_IDEMPOTENCY_CONFLICT` | Reused `Idempotency-Key` with different method/path/body hash |
| `409` | `ERR_STALE_VERSION` | Optimistic concurrency mismatch (`expected_updated_at` stale) |
| `410` | `ERR_INVITATION_EXPIRED` | Invitation token expired, already accepted, or revoked |
| `429` | `ERR_RATE_LIMITED` | Sliding-window rate limit exceeded (see `Retry-After` header) |
| `500` | `ERR_INTERNAL` | Unhandled server fault (internal details scrubbed) |
| `503` | `ERR_PROVIDER_NOT_CONFIGURED` | Payment/notification provider disabled or missing credentials |

---

## 4. Pagination, Delta-Sync & Optimistic Concurrency

1. **Cursor Pagination (Mobile & Large Tables):** `?cursor=<opaque_base64>&limit=25` (`limit` 1..100, default 25). Cursor encodes `(updated_at, id)` for deterministic keyset scanning without offset drift. Web admin tables also support `?page=1&page_size=25`.
2. **Delta Sync (Offline Flutter):** Collection endpoints supporting mobile sync accept `?updated_since=<ISO8601_UTC>&include_deleted=true`. When `include_deleted=true`, soft-deleted rows return with `deleted_at` populated so Flutter Drift/SQLite prunes local records accurately. `meta.sync.server_timestamp` records the high-water mark.
3. **Optimistic Concurrency:** Update endpoints accept `expected_updated_at` (ISO-8601 UTC) or `If-Unmodified-Since`. If the row's `updated_at` has advanced, the server returns `409 ERR_STALE_VERSION`.
4. **Idempotency Semantics:** `idempotency_keys` hashes `METHOD + PATH + canonical JSON body` (`SHA-256`). Replaying the same `Idempotency-Key` with the identical hash returns the cached response; reusing the key with a different payload returns `409 ERR_IDEMPOTENCY_CONFLICT`.

---

## 5. Rate Limiting Policy

| Endpoint Bucket | Limit | Window | Key Scope |
|---|---|---|---|
| Login (`POST /auth/login`) | 10 requests | 15 minutes | Client IP + normalized email |
| Password Reset (`POST /api/v1/auth/forgot-password`) | 5 requests | 15 minutes | Client IP + normalized email |
| Invitation Accept (`POST /api/v1/invitations/accept`) | 10 requests | 15 minutes | Client IP |
| Global Search (`GET /api/v1/search`) | 60 requests | 1 minute | Authenticated user ID |
| Standard Mutations (`POST`/`PATCH`/`DELETE /api/v1/*`) | 120 requests | 1 minute | Authenticated user ID |

Responses exceeding limits return `429 ERR_RATE_LIMITED` with `Retry-After`, `X-RateLimit-Limit`, and `X-RateLimit-Remaining` headers.

---

## 6. Phase 1 Endpoint Contracts

### 6.1 Health & Auth

#### `GET /api/v1/health`
- **Scope:** Public (minimal health) / Authenticated (includes DB & provider readiness counts).
- **200 Response (`HealthCheckResponseDto`):**
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "school360-api",
    "timestamp": "2026-12-01T14:00:00.000Z",
    "database": "connected",
    "providers_configured": { "payment": 0, "notification": 1 }
  },
  "meta": { "request_id": "...", "timestamp": "..." }
}
```

#### `GET /api/v1/auth/me`
- **Scope:** Authenticated (`profiles.account_status = 'active'`).
- **Response (`AuthMeResponseDto`):** Returns `user_id`, `email`, `full_name`, `account_status`, `active_school_id`, `active_role_key`, `platform_role_key`, resolved `permissions[]`, `memberships[]`, `active_school` (with signed logo URL & hex branding), and `redirect_path`.
- **Errors:** `401 ERR_UNAUTHORIZED`, `403 ERR_ACCOUNT_SUSPENDED`.

#### `POST /api/v1/auth/switch-school`
- **Scope:** Authenticated with active membership in target school.
- **Request:** `{ "target_school_id": "uuid" }` (`switchSchoolSchema`).
- **Behavior:** Verifies active membership in `target_school_id`, updates `HttpOnly` `mm_active_school_id` cookie, writes `audit_logs` (`tenant.switched`).
- **200 Response:** `{ "active_school_id": "uuid", "role_key": "school_admin", "permissions": [...], "redirect_path": "/dashboard" }`.
- **Errors:** `400 ERR_VALIDATION_FAILED`, `403 ERR_TENANT_ACCESS_DENIED`, `403 ERR_ACCOUNT_SUSPENDED`.

#### `POST /api/v1/auth/logout`
- **Scope:** Authenticated.
- **Behavior:** Signs out Supabase session, clears `mm_active_school_id`, logs `auth.logout`.
- **200 Response:** `{ "logged_out": true }`.

#### `POST /api/v1/auth/forgot-password` & `POST /api/v1/auth/reset-password`
- **Validation:** `forgotPasswordSchema` (`{ email }`) and `resetPasswordSchema` (`{ password, confirm_password }`).
- **200 Response:** `{ "message": "..." }` (never reveals whether email exists on forgot-password).

---

### 6.2 Invitations & Onboarding

#### `GET /api/v1/invitations`
- **Permission:** `users.view`
- **Query:** `cursorPaginationSchema`
- **200 Response:** Array of `InvitationDto` (never exposes `token_hash`).

#### `POST /api/v1/invitations`
- **Permission:** `users.invite` | **Headers:** `Idempotency-Key`
- **Request (`createInvitationSchema`):** `{ email, phone_e164?, role_id, campus_id?, expires_in_hours? }`
- **Behavior:** Generates cryptographically random token, stores SHA-256 `token_hash`, prevents inviting platform roles into tenant scope, logs `invite.created`.
- **201 Response (`CreateInvitationResponseDto`):** `{ invitation, accept_path }`.
- **Errors:** `409 ERR_CONFLICT` (pending invite already exists), `403 ERR_FORBIDDEN`.

#### `POST /api/v1/invitations/:id/revoke` & `POST /api/v1/invitations/:id/resend`
- **Permission:** `users.invite`
- **Behavior:** Revokes pending invite (`invite.revoked`) or rotates `token_hash` & extends expiry (`invite.resent`).

#### `GET /api/v1/invitations/verify?token=<raw_token>`
- **Scope:** Public token verification preview.
- **200 Response (`VerifyInvitationResponseDto`):** `{ valid, school_name, role_name, email_masked, expires_at, status }`.
- **Errors:** `404 ERR_NOT_FOUND`, `410 ERR_INVITATION_EXPIRED`.

#### `POST /api/v1/invitations/accept`
- **Scope:** Public / Authenticated onboarding (`acceptInvitationSchema`).
- **Request:** `{ token, full_name?, password?, phone_e164? }`
- **Behavior:** Atomically verifies `token_hash`, creates/links `auth.users` + `profiles`, activates `school_memberships`, marks invitation `accepted`, logs `invite.accepted`.
- **200 Response:** `{ school_id, membership_id, role_key, redirect_path }`.
- **Errors:** `410 ERR_INVITATION_EXPIRED`, `409 ERR_CONFLICT`.

---

### 6.3 School Settings, Campuses & Academic Structure

#### `GET /api/v1/schools/current` & `PATCH /api/v1/schools/current`
- **Permissions:** `school.settings.view` (`GET`), `school.settings.manage` (`PATCH`)
- **Validation:** `schoolUpdateSchema` (strict `#RRGGBB` hex colors, Ghana 16 regions check when `country_code = 'GH'`, `expected_updated_at` optimistic lock).
- **Audit:** Logs `school.branding_updated` / `school.settings_updated`.

#### `GET /api/v1/campuses`, `POST /api/v1/campuses`, `PATCH /api/v1/campuses/:id`, `DELETE /api/v1/campuses/:id`
- **Permissions:** `campuses.view` or `school.settings.view` (`GET`); `campuses.manage` (mutations).
- **Validation:** `createCampusSchema` / `updateCampusSchema`.

#### `GET/POST /api/v1/academic-years`, `POST /api/v1/academic-years/:id/activate`
- **Permissions:** `academics.view` (`GET`), `academics.setup.manage` (mutations).
- **Behavior:** `activate` atomically sets `is_current = true, status = 'active'` for the target year and unsets previous current years in the school.

#### `GET/POST /api/v1/academic-terms`, `POST /api/v1/academic-terms/:id/activate`
- **Permissions:** `academics.view` (`GET`), `academics.setup.manage` (mutations).

#### `GET/POST /api/v1/departments` & `GET/POST /api/v1/classes`
- **Permissions:** `academics.view` (`GET`), `academics.setup.manage` (mutations).
- **Validation:** `createDepartmentSchema`, `createClassSchema`.

---

### 6.4 Directory, Memberships & Roles

#### `GET /api/v1/students` & `POST /api/v1/students`
- **Permissions:** `students.view` (`GET`), `students.manage` (`POST`).
- **Query:** `deltaSyncSchema` (`cursor`, `limit`, `updated_since`, `include_deleted`).
- **Security:** Statutory IDs returned masked (`nhis_number_masked`, `ghana_card_masked`); `parent_guardian` / `student` scopes restricted by RLS.

#### `GET /api/v1/staff` & `POST /api/v1/staff`
- **Permissions:** `staff.view` (`GET`), `staff.manage` (`POST`).
- **Query:** `deltaSyncSchema`.
- **Security:** Statutory IDs returned masked (`ghana_card_masked`, `ssnit_number_masked`, `tin_number_masked`).

#### `GET /api/v1/memberships`, `PATCH /api/v1/memberships/:id/status`, `PATCH /api/v1/memberships/:id/role`
- **Permissions:** `users.view` (`GET`), `users.suspend` (`status`), `roles.manage` (`role`).
- **Behavior:** Suspending a membership immediately blocks subsequent requests (`403 ERR_ACCOUNT_SUSPENDED`) and logs `member.suspended`.

#### `GET /api/v1/roles`
- **Permissions:** `users.view` or `roles.manage`.
- **200 Response:** `RoleWithPermissionsDto[]` for the active school scope.

---

### 6.5 Search, Notifications, Audit, Integrations, Storage & Platform

#### `GET /api/v1/search?q=...`
- **Scope:** Authenticated + active tenant (`searchQuerySchema`).
- **Security:** Escapes `%`, `_`, `\` via `escapeLikePattern()` and only queries entity groups (`student`, `staff`, `class`, `campus`, `member`, `audit_log`) for which the caller holds view permission.

#### `GET /api/v1/notifications` & `PATCH /api/v1/notifications/:id/read`
- **Scope:** Authenticated + active tenant; returns ONLY `recipient_profile_id = ctx.userId`.

#### `GET /api/v1/audit-logs`
- **Permission:** `audit.view`
- **Query:** `auditLogFilterSchema` (`event_category`, `action`, `actor_id`, `resource_type`, `severity`, `from`, `to`, cursor pagination).

#### `GET /api/v1/integrations/providers` & `POST /api/v1/integrations/providers/:type/:key/health`
- **Permissions:** `integrations.view` (`GET`), `integrations.manage` or `integrations.view` (`POST health`).
- **Response:** Live configuration readiness (`READY` | `NOT_CONFIGURED` | `DEGRADED`) and `missing_keys[]` (never returns secret values).

#### `POST /api/v1/storage/signed-upload` & `POST /api/v1/storage/signed-download`
- **Permission:** `storage.signed_url.issue`
- **Validation:** `signedUploadRequestSchema` (blocks SVG, max size check), `signedDownloadRequestSchema` (60s-300s expiry), and tenant ownership verification.

#### `GET/POST /api/v1/platform/schools`
- **Permissions:** `platform.schools.view` (`GET`), `platform.schools.manage` (`POST`) - platform roles only.

---

## 7. Reserved Phase 2-9 API Namespaces

| Namespace | Phase | Core Endpoints | Required Permissions | Flutter Sync Ready |
|---|---|---|---|---|
| `/api/v1/admissions/*` | P2 | `/cycles`, `/applications`, `/:id/decision`, `/:id/enroll` | `admissions.view`, `admissions.manage`, `admissions.approve` | Yes (cycles/status) |
| `/api/v1/students/*` | P2 | `/:id`, `/:id/guardians`, `/:id/promote`, `/:id/transfer`, `/:id/consents` | `students.view`, `students.manage` | Yes (`updated_since`) |
| `/api/v1/academics/*` | P3 | `/subjects`, `/class-subjects`, `/timetables`, `/grading-scales`, `/assessments` | `academics.view`, `academics.setup.manage`, `academics.timetables.manage` | Yes (timetables) |
| `/api/v1/attendance/*` | P3 | `/sessions`, `/sessions/:id/records` | `attendance.view`, `attendance.mark` | Yes (offline upsert) |
| `/api/v1/results/*` | P3 | `/scores`, `/compile`, `/approve`, `/publish`, `/report-cards/:studentId` | `results.view`, `results.enter`, `results.approve`, `results.publish` | Yes (published results) |
| `/api/v1/finance/*` | P4 | `/fee-categories`, `/fee-structures`, `/invoices`, `/receipts`, `/ledger`, `/expenses`, `/reports/arrears-aging` | `finance.view`, `finance.setup`, `finance.reconcile`, `finance.expenses.manage` | Yes (invoices/receipts) |
| `/api/v1/payments/*` | P4 | `/initialize`, `/webhooks/:provider`, `/manual-verify` | `finance.collect`, `finance.reconcile` (webhooks HMAC-verified) | Yes (checkout init) |
| `/api/v1/communications/*` | P5 | `/templates`, `/announcements`, `/threads`, `/events`, `/preferences` | `communications.send`, `communications.templates.manage` | Yes (threads/events) |
| `/api/v1/portal/*` | P5 | `/wards`, `/wards/:studentId/summary`, `/assignments` | `portal.parent.access`, `portal.student.access` | Yes (primary mobile) |
| `/api/v1/hr/*` | P6 | `/contracts`, `/leave-types`, `/leave-requests`, `/:id/decision` | `staff.view`, `staff.manage`, `hr.leave.approve` | Partial (leave/my-info) |
| `/api/v1/payroll/*` | P6 | `/statutory-configs`, `/runs`, `/:id/compute`, `/:id/approve`, `/payslips`, `/statutory-exports` | `payroll.view`, `payroll.run` | Partial (own payslips) |
| `/api/v1/library/*` | P7 | `/books`, `/loans` | `library.manage` | Optional |
| `/api/v1/hostel/*` | P7 | `/houses`, `/allocations`, `/exeats` | `hostel.manage` | Yes (exeat alerts) |
| `/api/v1/transport/*` | P7 | `/routes`, `/trips` | `transport.manage` | Yes (offline trip logs) |
| `/api/v1/inventory/*` | P7 | `/items`, `/movements` | `inventory.manage` | Optional |
| `/api/v1/analytics/*` & `/compliance/*` | P8 | `/overview`, `/risk-alerts`, `/emis-export` | `analytics.view`, `reports.export` | Summary read-only |
| `/api/v1/privacy/*` & `/automations/*` | P8 | `/sar-requests`, `/retention/dry-run`, `/retention/execute`, `/rules` | `privacy.sar.manage`, `automations.manage` | Web admin |
| `/api/v1/mobile/*`, `/sync/*`, `/consolidation/*` | P9 | `/devices/register`, `/sync/delta`, `/sync/batch`, `/consolidation/overview`, `/currencies/rates` | Role-scoped + `school.settings.view` / `analytics.view` | Core mobile sync |
