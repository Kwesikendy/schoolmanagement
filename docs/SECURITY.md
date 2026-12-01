# Security Architecture, Pentest Specification & Ghana Act 843 Compliance

**Compliance Frameworks:** Ghana Data Protection Act, 2012 (Act 843) & OWASP Top 10 (2021)  
**Authorization Model:** Zero-Trust Server-Side Tenant Resolution + Granular RBAC (15 Roles, 53 Permissions) + PostgreSQL RLS  

---

## 1. Security Architecture & Trust Boundaries

```text
[Zone 0: Untrusted Client]
  Browser (Next.js Client Components) / Future Flutter Mobile App
  - Holds ONLY anon key (public) + session cookie / Bearer JWT
  - NEVER holds SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL, or provider secrets
        │
        ▼
[Zone 1: Edge & Transport Middleware (`apps/web/src/middleware.ts`)]
  - Enforces TLS, CSP with per-request nonces, HSTS, X-Frame-Options: DENY
  - Enforces CORS allowlist (`ALLOWED_ORIGINS`, never `*` with credentials)
  - Enforces CSRF `Origin`/`Host` check on cookie-authenticated mutations
  - Applies sliding-window rate limits (auth, search, mutations)
        │
        ▼
[Zone 2: Server Context Resolver & RBAC (`apps/web/src/lib/*`)]
  - Calls `await supabase.auth.getUser()` (never trusts `getSession()` alone)
  - Resolves `school_id` from `HttpOnly` `mm_active_school_id` or `X-Active-School-Id`
  - Verifies active `profiles`, `school_memberships`, and `schools`
  - Rejects client `school_id` tampering (`403 ERR_TENANT_ACCESS_DENIED`)
  - Enforces `requirePermission(ctx, permissionKey)` (default deny)
        │
        ▼
[Zone 3: PostgreSQL RLS & Private Storage (`supabase/`)]
  - `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on all tenant tables
  - `audit_logs` immutable via `BEFORE UPDATE OR DELETE` trigger
  - 5 private storage buckets (`public = false`) with `{school_id}/...` prefix RLS
```

### Secret Isolation Rule

- `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, `APP_ENCRYPTION_KEY`, and all payment/SMS/email/WhatsApp/FCM secrets are restricted exclusively to `import 'server-only'` backend modules.
- Automated build/bundle checks scan `.next/static/` and `NEXT_PUBLIC_*` definitions to confirm zero secret leakage into client code.

---

## 2. Threat Model & OWASP Top 10 (2021) Control Mapping

| OWASP Category | School360 Threat Vector | Implemented Control |
|---|---|---|
| **A01: Broken Access Control** | Cross-tenant IDOR, tampered `school_id` in payload/query, direct navigation to restricted routes | Server-only tenant resolution (`mm_active_school_id` / verified `X-Active-School-Id`), `assertNoTenantTampering()`, centralized `requirePermission()`, and PostgreSQL `FORCE ROW LEVEL SECURITY` |
| **A02: Cryptographic Failures** | Plaintext invite tokens, unmasked Ghana Card/SSNIT exposure, leaked secrets | SHA-256 hashed invite tokens (`invitations.token_hash`), TLS 1.2+, AES-256 at rest, masked statutory ID projections (`maskSensitiveId`) |
| **A03: Injection** | `ILIKE` wildcard abuse in global search, CSS injection in dynamic school branding, SQL injection | Parameterized SQL / PostgREST queries, `escapeLikePattern()` (`\`, `%`, `_`), strict `/^#[0-9A-Fa-f]{6}$/` hex validation before server-side HSL conversion |
| **A04: Insecure Design** | Unconfigured payment/notification providers faking success in production or staging | `ProviderNotConfiguredError` (`503 ERR_PROVIDER_NOT_CONFIGURED`) & `failed_not_configured` delivery status whenever credentials are missing or disabled |
| **A05: Security Misconfiguration** | Public storage buckets, permissive CORS `*`, missing CSP/frame headers | All 5 Storage buckets `public = false`, explicit `ALLOWED_ORIGINS` allowlist, strict CSP + `X-Frame-Options: DENY` + `nosniff` |
| **A06: Vulnerable & Outdated Components** | Native `node-gyp` supply-chain build scripts, unpinned dependencies | `pnpm-workspace.yaml` `allowBuilds` allowlist permitting only verified prebuilt binaries; pinned lockfile (`pnpm install --frozen-lockfile`) |
| **A07: Identification & Authentication Failures** | Trusting unverified JWT cookies (`getSession()`), suspended users retaining valid JWTs, brute-force login | Server-side `supabase.auth.getUser()`, live DB check on `profiles.account_status` + `school_memberships.status`, sliding-window rate limits |
| **A08: Software & Data Integrity Failures** | Forged Paystack/MoMo webhooks, audit log tampering, duplicate financial charges | HMAC webhook signature verification, `prevent_audit_log_mutation()` DB trigger, `Idempotency-Key` SHA-256 payload hashing |
| **A09: Security Logging & Monitoring Failures** | Silent tenant tampering, unlogged role escalations, secret leakage in logs | Immutable `audit_logs` capturing auth, RBAC, tenant, storage, and tampering events with `redactSensitiveKeys()` scrubbing |
| **A10: Server-Side Request Forgery (SSRF)** | Arbitrary callback/webhook URLs or SVG XSS uploads | Strict Zod URL & `ALLOWED_UPLOAD_MIME_TYPES` allowlists (blocking `image/svg+xml`), path traversal rejection (`..`, `\`, control chars) |

---

## 3. Canonical RBAC Matrix (15 Roles x 53 Granular Permissions)

Permission keys below match `@school360/api-contracts` (`ALL_PERMISSIONS`, `PERMISSION_CATALOG`, `ROLE_PERMISSIONS_MAP`) 1:1.

### 3.1 Platform Roles (3 Roles)

| Role Key | Scope | Assigned Permissions |
|---|---|---|
| `platform_super_admin` | Platform | `platform.schools.view`, `platform.schools.manage`, `platform.billing.manage`, `platform.audit.view`, `school.settings.view`, `school.settings.manage`, `campuses.view`, `campuses.manage`, `academics.view`, `academics.setup.manage`, `users.view`, `users.invite`, `users.manage`, `users.suspend`, `roles.manage`, `integrations.view`, `integrations.manage`, `audit.view`, `storage.signed_url.issue`, `privacy.sar.manage` |
| `platform_support` | Platform | `platform.schools.view`, `platform.audit.view`, `school.settings.view`, `campuses.view`, `users.view`, `students.view`, `integrations.view`, `audit.view` |
| `platform_billing` | Platform | `platform.schools.view`, `platform.billing.manage` |

### 3.2 School Roles (12 Roles)

| Role Key | Assigned Permissions |
|---|---|
| `school_owner` | All 49 school-scoped permissions (every permission in `ALL_PERMISSIONS` except `platform.*`) |
| `school_admin` | `school.settings.view`, `school.settings.manage`, `campuses.view`, `campuses.manage`, `academics.view`, `academics.setup.manage`, `academics.timetables.manage`, `users.view`, `users.invite`, `users.manage`, `users.suspend`, `roles.manage`, `admissions.view`, `admissions.manage`, `admissions.approve`, `students.view`, `students.manage`, `staff.view`, `staff.manage`, `hr.leave.approve`, `attendance.view`, `attendance.mark`, `results.view`, `results.enter`, `finance.view`, `finance.setup`, `communications.send`, `communications.templates.manage`, `library.manage`, `hostel.manage`, `transport.manage`, `inventory.manage`, `integrations.view`, `integrations.manage`, `audit.view`, `storage.signed_url.issue`, `analytics.view`, `reports.export`, `privacy.sar.manage`, `automations.manage` |
| `principal_head` | `school.settings.view`, `campuses.view`, `academics.view`, `academics.setup.manage`, `academics.timetables.manage`, `users.view`, `admissions.view`, `admissions.approve`, `students.view`, `students.manage`, `staff.view`, `staff.manage`, `hr.leave.approve`, `attendance.view`, `attendance.mark`, `results.view`, `results.enter`, `results.approve`, `results.publish`, `finance.view`, `communications.send`, `audit.view`, `storage.signed_url.issue`, `analytics.view`, `reports.export` |
| `bursar_accountant` | `school.settings.view`, `campuses.view`, `students.view`, `staff.view`, `finance.view`, `finance.setup`, `finance.collect`, `finance.reconcile`, `finance.expenses.manage`, `payroll.view`, `payroll.run`, `integrations.view`, `communications.send`, `storage.signed_url.issue`, `analytics.view`, `reports.export` |
| `registrar_admissions` | `school.settings.view`, `campuses.view`, `academics.view`, `users.view`, `admissions.view`, `admissions.manage`, `admissions.approve`, `students.view`, `students.manage`, `results.view`, `communications.send`, `storage.signed_url.issue` |
| `class_teacher` | `academics.view`, `students.view`, `attendance.view`, `attendance.mark`, `results.view`, `results.enter`, `communications.send`, `storage.signed_url.issue` |
| `teacher` | `academics.view`, `students.view`, `attendance.view`, `attendance.mark`, `results.view`, `results.enter` |
| `librarian` | `students.view`, `library.manage` |
| `hostel_warden` | `students.view`, `attendance.view`, `attendance.mark`, `hostel.manage` |
| `transport_officer` | `students.view`, `transport.manage` |
| `parent_guardian` | `students.view`, `attendance.view`, `results.view`, `finance.view`, `finance.collect`, `portal.parent.access`, `storage.signed_url.issue` |
| `student` | `academics.view`, `students.view`, `attendance.view`, `results.view`, `portal.student.access`, `storage.signed_url.issue` |

*Note: `teacher`, `class_teacher`, `parent_guardian`, and `student` are additionally constrained at row level by PostgreSQL RLS (assigned classes/subjects, linked `guardian_students` wards, or own `profile_id`).*

---

## 4. Transport, Headers, CSRF, CORS & Rate Limiting

### HTTP Security Headers (Applied in `apps/web`)

| Header | Value | Purpose |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'nonce-{nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' {SUPABASE_URL}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` | XSS and clickjacking mitigation |
| `X-Frame-Options` | `DENY` | Legacy clickjacking defense |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME-type sniffing |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Protects tokens/paths in referrers |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | Restricts browser hardware APIs |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (HTTPS prod) | Enforces HTTPS |

### CSRF, CORS & Hex Branding Safety

- **CSRF:** Session and active-school cookies (`mm_active_school_id`) use `HttpOnly; SameSite=Lax; Path=/; Secure` (in HTTPS prod). State-changing cookie-authenticated requests validate `Origin` / `Referer` against `NEXT_PUBLIC_APP_URL` and `ALLOWED_ORIGINS`.
- **CORS:** API routes check `Origin` against the explicit `ALLOWED_ORIGINS` allowlist. Wildcard `*` is forbidden whenever credentials or cookies are permitted.
- **Hex Branding Safety:** `brand_primary_hex` and `brand_accent_hex` must match `/^#[0-9A-Fa-f]{6}$/` in Zod (`hexColorSchema`), PostgreSQL `CHECK` constraint, and `hexToHslTriplet()` before rendering CSS custom properties.

---

## 5. Immutable Audit Logging & Secret Scrubbing

### Mandatory Audited Events

- **Auth:** `auth.login`, `auth.login_failed`, `auth.logout`, `auth.password_reset`
- **Invitations & RBAC:** `invite.created`, `invite.resent`, `invite.accepted`, `invite.revoked`, `member.role_changed`, `member.suspended`, `member.activated`
- **Tenant & Admin:** `tenant.switched`, `school.branding_updated`, `school.settings_updated`, `provider.config_updated`, `storage.signed_url_issued`
- **Security & Privacy:** `security.tenant_tampering_attempt`, `privacy.sar_exported`, `privacy.record_anonymized`

### Payload Scrubbing Rules

Before inserting `before_state` or `after_state` into `audit_logs`, `redactSensitiveKeys()` recursively masks any key matching `(password|passcode|secret|token|api[_-]?key|service[_-]?role|private[_-]?key|authorization|cookie|webhook[_-]?secret)` with `"[REDACTED]"`.

---

## 6. Automated Pentest & Security Verification Checklist

Every release executes automated verification across all **21 security test vectors**:

| Test ID | Category | Attack / Verification Scenario | Expected Outcome |
|---|---|---|---|
| `T-RLS-01` | RLS Isolation | School A user queries School B students/staff/campuses via SQL/REST | `0` rows returned |
| `T-RLS-02` | RLS Isolation | School A user attempts `INSERT` with School B `school_id` | PostgreSQL RLS rejects (`42501`) |
| `T-RLS-03` | RLS Isolation | School A user attempts `UPDATE`/`DELETE` on School B row ID | `0` rows affected / rejected |
| `T-RLS-04` | RLS & Immutability | User attempts `UPDATE` or `DELETE` on `audit_logs`; soft-deleted row excluded | Trigger raises `'audit_logs is immutable'`; soft-deleted rows hidden |
| `T-TEN-01` | Tenant Tampering | API mutation includes School B `school_id` in JSON body | `403 ERR_TENANT_ACCESS_DENIED` + `audit_logs` warning |
| `T-TEN-02` | Tenant Tampering | API request passes School B `school_id` in query string | `403 ERR_TENANT_ACCESS_DENIED` + `audit_logs` warning |
| `T-TEN-03` | Tenant Tampering | `X-Active-School-Id` or `mm_active_school_id` forged for non-member school | `403 ERR_TENANT_ACCESS_DENIED` |
| `T-TEN-04` | Tenant Switch | User calls `POST /api/v1/auth/switch-school` targeting non-member school | `403 ERR_TENANT_ACCESS_DENIED`, cookie unchanged |
| `T-RBAC-01` | Vertical Escalation | `teacher` calls `PATCH /api/v1/schools/current` or `POST /api/v1/invitations` | `403 ERR_FORBIDDEN` |
| `T-RBAC-02` | Horizontal Escalation | School user calls `/api/v1/platform/schools` | `403 ERR_FORBIDDEN` |
| `T-RBAC-03` | Session Revocation | Suspended user replays still-valid JWT | `403 ERR_ACCOUNT_SUSPENDED` |
| `T-RBAC-04` | Unauthenticated | Protected `/api/v1/*` route called without session/Bearer JWT | `401 ERR_UNAUTHORIZED` |
| `T-STR-01` | Storage Isolation | Unauthenticated GET against private bucket object | `401`/`403` denied |
| `T-STR-02` | Storage Isolation | School A user requests signed download for School B asset | `403 ERR_FORBIDDEN` / `404 ERR_NOT_FOUND` |
| `T-STR-03` | Path Traversal | Upload/download request containing `../`, `\`, leading `/`, or SVG | `400 ERR_VALIDATION_FAILED` |
| `T-SEC-01` | Secret Isolation | Scan `.next/static/` and client bundles for `SUPABASE_SERVICE_ROLE_KEY` / secrets | `0` matches |
| `T-SEC-02` | Open Redirect | Login with `?next=https://evil.example` or `//evil.example` | `sanitizeRedirectPath` forces `/dashboard` |
| `T-SEC-03` | Invite Replay | Accept already-accepted, revoked, or expired invitation token | `410 ERR_INVITATION_EXPIRED` |
| `T-SEC-04` | XSS / CSS Injection | Submit `#000000; background:url(...)` in `brand_primary_hex` or `<script>` in motto | `400 ERR_VALIDATION_FAILED` / React escaped |
| `T-SEC-05` | Search Injection | Search `/api/v1/search?q=%_%` or SQL metacharacters | Escaped via `escapeLikePattern()`, parameterized query safe |
| `T-SEC-06` | Headers & Rate Limit | Inspect response security headers and burst auth requests past threshold | Headers present; burst returns `429 ERR_RATE_LIMITED` |

---

## 7. Ghana Data Protection Act, 2012 (Act 843) Compliance Guide

MasterMade School360 aligns engineering controls directly to Ghana's **Data Protection Act, 2012 (Act 843)** enforced by the Data Protection Commission (DPC):

### 7.1 Roles & Accountability (Sections 17, 27, 46-53)
- **Data Controller:** Each subscribing school (`schools.dpc_registration_number`) determines the purposes and means of processing student, guardian, and staff personal data.
- **Data Processor:** **Master Made Enterprise Ltd** (`platform_organizations.dpc_registration_number` and `privacy_officer_email`) processes personal data strictly on documented instructions from each Data Controller under a signed Data Processing Agreement (DPA).

### 7.2 DPC Registration Workflow
- School onboarding settings capture `schools.dpc_registration_number` and Data Protection Officer (DPO) contact metadata (`PRIVACY_DPO_EMAIL`).
- Platform governance surfaces registration status and annual DPC renewal reminders.

### 7.3 Lawful Basis & Minor/Guardian Consent (Sections 18, 20)
- **Statutory / Contractual Basis:** Core enrollment, academic records, fee invoicing, and statutory GES/WAEC/SSNIT/GRA reporting operate under statutory/contractual necessity.
- **Consent-Gated Processing:** Student photos, optional health/NHIS sharing, external WhatsApp/marketing messaging, and future AI features require verified guardian consent recorded in `guardian_students.consent_granted = true`, `students.guardian_consent_at`, and `students.guardian_consent_by` (expanded to granular `guardian_consents` in Phase 2).

### 7.4 Data Minimization & Statutory Identifier Protection (Sections 19, 21, 22)
- Sensitive statutory numbers (Ghana Card `GHA-XXXXXXXXX-X`, NHIS, SSNIT, TIN) are stored masked (`*_masked`) and/or one-way hashed (`ghana_card_hash`) rather than exposed in general listings.
- Column projection obeys least privilege: classroom `teacher` accounts never read staff SSNIT/TIN or guardian financial records.

### 7.5 Data Quality & Rectification (Sections 23, 43)
- Zod normalization (`normalizeGhanaPhone`, `ghanaCardSchema`, `ghanaPostGpsSchema`) prevents malformed PII ingestion.
- Rectification edits by authorized staff or guardians record `before_state` and `after_state` in immutable `audit_logs`.

### 7.6 Retention, Disposal & Anonymization (Section 24)

| Data Domain | Retention Standard | End-of-Lifecycle Action |
|---|---|---|
| Fee invoices, receipts, payment ledgers, payroll | **7 years** (Ghana Revenue Authority & Companies Act) | Retain financial totals; anonymize linked student/staff PII only after statutory window |
| Academic transcripts & BECE/WASSCE records | Long-term archival (school policy) | Archive inactive graduates; restrict active views |
| Rejected admissions applications | **1 to 2 years** | Soft-delete then PII anonymization |
| Immutable security `audit_logs` | **7 years** | Read-only archive; zero `UPDATE`/`DELETE` |
| Soft-deleted directory records | **30-day recovery window** | Phase 8 retention job sets `anonymized_at`, scrubs names/phones/IDs while keeping FK aggregates intact |

### 7.7 Security Safeguards (Sections 28-30)
- Encryption in transit (TLS 1.2+) and at rest (AES-256 managed PostgreSQL and Storage).
- Strict tenant isolation via server-side context + PostgreSQL `FORCE ROW LEVEL SECURITY`.
- Private-only Storage buckets (`public = false`) with 60s-300s signed URLs and least-privilege RBAC.

### 7.8 Cross-Border Data Transfers (Section 18 / Adequacy)
- `schools.data_residency_region` records the active hosting region (e.g., `af-south-1` or `eu-west-1`).
- Sub-processors (Supabase, hosting provider, Paystack, Hubtel/Arkesel, Resend/SMTP, Meta WhatsApp, FCM) are governed by DPAs and Standard Contractual Clauses (SCCs) with explicit school opt-in for external messaging/AI channels.

### 7.9 Breach Notification Runbook (Section 31)
1. **Detection & Containment:** Alert on `security.tenant_tampering_attempt` spikes, unauthorized `audit_logs` anomalies, or credential compromise; immediately suspend affected memberships/keys.
2. **Forensic Triage (< 24 hours internal):** Reconstruct scope (`school_id`, `actor_id`, `resource_type`) using immutable `audit_logs` and `request_id` traces.
3. **Notification (<= 72 hours target / as soon as reasonably practicable):** Master Made Enterprise Ltd notifies affected Data Controllers (Schools) and supports mandatory notification to the **Data Protection Commission (DPC)** and affected data subjects as required by Section 31 of Act 843.

### 7.10 Data Subject Rights: SAR & Objection (Sections 35-42)
- Subject Access Requests (access export, rectification, erasure/anonymization, objection to direct marketing) are governed by `privacy.sar.manage` (Phase 8 `sar_requests` with a 30-day statutory SLA).
- Fulfilled SAR exports are packaged into private `exports-reports` storage and shared solely via short-lived expiring signed URLs (`60-300s`).
- Communication opt-out flags (`allow_sms`, `allow_whatsapp`, `allow_email`) immediately block non-statutory outreach.
