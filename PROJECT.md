# Project: MasterMade School360 (Phase 1 Foundation + Phases 2-9 Roadmap)

**Client / Organization:** Master Made Enterprise Ltd (Primary Market: Ghana; International Expansion Ready)  
**Workspace Root:** `d:\School` (resolved target of `~/teamwork_projects/mastermade_school360`)  
**Integrity Mode:** `development`  
**Authoritative Spec:** `d:\School\.agents\teamwork\ORIGINAL_REQUEST.md`  
**Survey Baselines:**
- `d:\School\.agents\teamwork\explorer_survey_1\handoff.md` (Environment, Tooling & Local DB/Supabase Strategy)
- `d:\School\.agents\teamwork\spec_miner_survey_2\handoff.md` (Requirements, Schema, RBAC, Act 843, API & Phase 2-9 Spec)
- `d:\School\.agents\teamwork\explorer_survey_3\handoff.md` (UI/UX Design System, Next.js Stack & Security/Pentest Blueprint)

---

## Architecture

### System & Monorepo Topology
MasterMade School360 is a multi-tenant, commercial-grade School ERP/SaaS platform built as a `pnpm` (`12.4.2`) + `turbo` monorepo in `d:\School`:
- **`apps/web`**: Next.js App Router (React 19, strict TypeScript, Tailwind CSS, shadcn/ui `new-york`, Radix UI, Lucide, React Hook Form + Zod, TanStack Query v5, `@supabase/ssr`). Serves both the SSR/RSC authenticated web shell and the versioned `/api/v1/*` REST endpoints consumable by future Flutter mobile apps.
- **`packages/shared`**: Pure TypeScript domain constants (Ghana 16 regions, currency `GHS`, `Africa/Accra`, curriculum frameworks), formatting utilities (`formatCurrencyGHS` with `tabular-nums`, `+233` phone normalizer), and typed domain errors (`AppError`, `AuthorizationError`, `TenantAccessError`, `ProviderNotConfiguredError`).
- **`packages/validation`**: Canonical Zod schemas shared across RHF forms, Next.js Server Actions, `/api/v1/*` handlers, and environment validation (zero secrets).
- **`packages/api-contracts`**: Versioned `/api/v1/*` TypeScript DTOs, standard response/error envelopes, canonical error codes, delta-sync/cursor pagination types, and RBAC role/permission key catalogs for Web and future Flutter apps (no Flutter code scaffolded in Phase 1).
- **`packages/integrations`**: Typed server-side Payment (`paystack`, `mtn_momo`, `telecel_cash`, `at_money`, `bank_transfer`, `manual`) and Notification (`email`, `sms`, `whatsapp`, `push`, `in_app`) provider interfaces and implementations that fail explicitly (`NOT_CONFIGURED` / `ProviderNotConfiguredError`) when unconfigured and never fabricate fake successes.
- **`supabase/`**: Versioned PostgreSQL migrations (`supabase/migrations/*.sql`), `supabase/seed.sql`, and `supabase/config.toml` establishing the full multi-tenant hierarchy, RBAC, immutable `audit_logs`, private Storage buckets, and strict PostgreSQL RLS policies.
- **`docs/`**: `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `SECURITY.md` (Ghana Data Protection Act, 2012 Act 843 aligned), `DEPLOYMENT.md`, and detailed Phase 2-9 milestone plans (`PHASE_2_TO_9_ROADMAP.md` + `docs/roadmap/phase-02..09-*.md`).
- **`tests/`**: Unit (`tests/unit/`), DB/RLS (`tests/db/`), Integration (`tests/integration/`), Security/Pentest (`tests/security/`), and Opaque-Box E2E (`tests/e2e/`) suites plus the local non-Docker PostgreSQL + Supabase test runtime (`tests/helpers/`).

### Local Environment & Non-Docker Supabase Verification Architecture
Per environment survey (`explorer_survey_1`): Docker Desktop, Supabase CLI, and system `psql` are unavailable (`VirtualizationFirmwareEnabled: False`, `IsAdmin: False`, ~2.46 GB free RAM). Therefore:
1. `supabase/migrations/*.sql`, `supabase/seed.sql`, and `supabase/config.toml` remain 100% standard Supabase PostgreSQL SQL compatible with hosted Supabase and `supabase start`.
2. Local verification runs genuine user-space PostgreSQL via **`embedded-postgres` (`@embedded-postgres/windows-x64`)** (real native `postgres.exe` + `initdb.exe`) bootstrapped with test-only Supabase compatibility schemas/roles (`auth.users`, `auth.uid()`, `auth.jwt()`, `auth.role()`, `storage.buckets`, `storage.objects`, `anon`, `authenticated`, `service_role`) before running `supabase/migrations/*.sql`.
3. A real local Supabase-compatible HTTP test server (`tests/helpers/local-supabase-server.ts` on `:54321`) backed directly by that `embedded-postgres` database and local disk storage executes genuine SQL under `SET LOCAL ROLE authenticated` + `request.jwt.claims` (enforcing real PostgreSQL RLS), real `HS256` JWTs, and HMAC-signed storage URLs so `@supabase/supabase-js`, `@supabase/ssr`, and Playwright E2E tests run end-to-end without mocking auth or bypassing RLS.
4. Root `package.json` MUST configure `pnpm.onlyBuiltDependencies` for prebuilt binaries (`embedded-postgres`, `esbuild`, `sharp`, `@tailwindcss/oxide`) and avoid native `node-gyp` C++ addons.

### Data Flow & Zero-Trust Security Boundaries
1. **Authentication**: Server-side routes/layouts authenticate exclusively via `await supabase.auth.getUser()` (never trusting `getSession()` alone) and verify `profiles.account_status === 'active'` and `school_memberships.status === 'active'`.
2. **Server-Side Tenant Resolution**: Active `school_id` is resolved strictly server-side from an `HttpOnly; SameSite=Lax; Path=/` cookie (`mm_active_school_id`) or API `X-Active-School-Id` header cross-checked against active `school_memberships` in PostgreSQL. Any client-supplied `school_id` in request body or query params that differs from the resolved context or lacks membership is rejected with `403 ERR_TENANT_ACCESS_DENIED` and logged to `audit_logs`.
3. **Authorization**: Every Server Action and `/api/v1/*` route executes `requireAuth()` -> `requireTenant()` -> `requirePermission(permissionKey)` (default deny). `SUPABASE_SERVICE_ROLE_KEY` is restricted to `import 'server-only'` modules and never serialized to client code.
4. **Immutable Audit & Act 843 Compliance**: `audit_logs` blocks `UPDATE` and `DELETE` via RLS + database trigger. Sensitive statutory fields (Ghana Card, NHIS, SSNIT, TIN) are masked/hashed, minors require guardian consent metadata, and all school branding CSS variables are validated as strict `#RRGGBB` hex before server-side HSL conversion.

---

## Feature Inventory

Every feature from `ORIGINAL_REQUEST.md` (R1-R5 and all 11 Acceptance Criteria) is assigned to a milestone below:

| # | Feature | Description | Milestone | Source |
|---|---|---|---|---|
| F01 | Monorepo Structure Initialization | Initialize `apps/web`, `packages/{shared,validation,api-contracts,integrations}`, `supabase/`, `docs/`, `tests/` with pnpm workspaces + turbo | M1 | R1, AC1 |
| F02 | Strict TypeScript, Lint & Build Gates | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`), ESLint, and `next build` pass with zero errors | M1, M5 | AC1 |
| F03 | Environment Template & Secret Isolation | `.env.example` documents all vars; Zod env validator; zero `SUPABASE_SERVICE_ROLE_KEY` or secrets in client bundles | M1, M3 | R1, AC2 |
| F04 | Core Documentation & Phase 2-9 Plans | `docs/{ARCHITECTURE,DATABASE,API,SECURITY,DEPLOYMENT}.md` + detailed Phase 2-9 milestone plans | M1 | R1, AC3 |
| F05 | Versioned SQL Migrations | Ordered SQL migrations in `supabase/migrations/` applying cleanly to real PostgreSQL/Supabase | M2 | R2, AC4 |
| F06 | Enterprise-to-Member Hierarchy Schema | `platform_organizations -> schools -> campuses -> academic_years -> academic_terms -> departments -> classes -> staff & students` + `guardian_students` | M2 | R2 |
| F07 | Platform, RBAC, Ops & Finance Schema | `profiles`, `roles`, `permissions`, `role_permissions`, `platform_memberships`, `school_memberships`, `invitations`, `audit_logs`, `idempotency_keys`, `notifications`, provider configs/deliveries/transactions, `file_assets`, subscriptions | M2 | R2, R3, R5 |
| F08 | Ghana & International Localization Columns | `GHS` default (`NUMERIC(14,2)`), `Africa/Accra`, `+233` phone normalization, 16 regions/MMDAs, GhanaPost GPS, NaCCA/GES/WAEC/Cambridge/IB, Ghana Card/NHIS/SSNIT/BECE/WASSCE fields | M2 | R1, R2 |
| F09 | Soft-Delete & Updated-At Triggers | `updated_at` trigger + `deleted_at`/`deleted_by` + partial unique indexes (`WHERE deleted_at IS NULL`) | M2 | R2 |
| F10 | Strict Tenant RLS Policies | `ENABLE` + `FORCE ROW LEVEL SECURITY` and SELECT/INSERT/UPDATE/DELETE policies scoped by `auth.uid()` and `school_id` on every tenant table | M2 | R2, AC4, AC5 |
| F11 | Private Storage Buckets & Signed URLs | 5 private buckets (`school-branding`, `student-documents`, `staff-documents`, `finance-receipts`, `exports-reports`) with `{school_id}/...` RLS + short-lived signed URLs | M2, M3 | R2, AC4, AC5 |
| F12 | Supabase Auth Login & Session Management | Email/password login (`@supabase/ssr` cookie + Bearer JWT), logout, token refresh, `getUser()` server verification | M3 | R3, AC7 |
| F13 | Password Recovery & Reset Flow | Forgot-password email request + token-verified password reset + audit event | M3 | R3, AC7 |
| F14 | Invitation-Based Onboarding | Hashed single-use time-bounded invite tokens, accept/revoke/resend, account creation/linking + membership activation | M3 | R3, AC7 |
| F15 | Account Activation, Suspension & Multi-School | Multi-school membership per user; activation/suspension blocks active JWTs immediately (`403 ERR_ACCOUNT_SUSPENDED`) | M3 | R3, AC7 |
| F16 | Role-Based Post-Login Redirects | Platform roles -> `/platform`, school staff -> `/dashboard`, parent/student -> scoped view, suspended -> `/suspended` | M3, M5 | AC7 |
| F17 | Server-Side Tenant Context Resolution | Server-only `school_id` resolution from `HttpOnly` cookie / verified `X-Active-School-Id` header; client `school_id` tampering rejected with `403` | M3 | R3, AC6 |
| F18 | Authorized Multi-School Switching | Server-verified `POST /api/v1/auth/switch-school` updating `HttpOnly` cookie, audit logging, and resetting client cache | M3, M5 | R3, R4, AC7 |
| F19 | Centralized Granular Permission Engine | `requireAuth -> requireTenant -> requirePermission` enforcing ~40+ granular keys (`students.view`, `finance.collect`, `results.approve`, etc.) server-side | M3 | R3, AC8 |
| F20 | Platform vs School Role Separation | 3 platform roles + 12 school roles strictly separated across `/platform/*` and tenant routes | M3 | R3 |
| F21 | Immutable Audit Trail | Append-only `audit_logs` blocking `UPDATE`/`DELETE` via DB trigger + RLS; captures auth, RBAC, tenant, admin & tampering events | M2, M3 | R3, AC8 |
| F22 | Responsive App Shell & Design System | `Plus Jakarta Sans` + `JetBrains Mono`, matte `#F8FAFC`/`#EEF2F6`, `#FFFFFF` cards/inputs, per-school validated hex branding, selective `.neu-*`, zero em dashes/gratuitous gradients | M5 | R4, AC9 |
| F23 | Permission-Filtered Sidebar Navigation | Server + client filtered navigation manifest; direct unauthorized route access blocked server-side | M5 | R4, AC9 |
| F24 | Top Navigation Controls (Functional) | Live DB-backed School Switcher, RBAC/tenant-scoped `cmdk` Global Search, Notifications Popover + mark-read, Profile/Logout menu | M5 | R4, AC9 |
| F25 | Live DB-Backed Dashboard & Core Views | Real PostgreSQL counts & management views (`/dashboard`, `/academics`, `/directory`, `/settings/{school,team,audit-logs,integrations}`, `/platform`) with zero hardcoded metrics | M5 | R4, AC9 |
| F26 | Payment Provider Abstraction & Validation | `PaymentProvider` interface (`paystack`, `mtn_momo`, `telecel_cash`, `at_money`, `bank_transfer`, `manual`) returning `NOT_CONFIGURED` / `ProviderNotConfiguredError` when unconfigured | M4 | R5, AC10 |
| F27 | Notification Provider Abstraction & Validation | `NotificationProvider` interface (`email`, `sms`, `whatsapp`, `push`, `in_app`) failing explicitly when unconfigured (`failed_not_configured`), persisting `in_app` to DB | M4 | R5, AC10 |
| F28 | Automated Verification & E2E Test Suites | Unit, DB/RLS (`T-RLS-*`), Integration/Security (`T-TEN-*`, `T-RBAC-*`, `T-STR-*`, `T-SEC-*`), and Opaque-Box E2E Tiers 1-4 + Tier 5 adversarial hardening | M2, M3, M4, E2E, M7 | R5, AC5-AC11 |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|---|---|---|---|
| M1 | Workspace, Shared Packages & Docs | Root monorepo config (`pnpm` + `turbo`), `.env.example`, `packages/{shared,validation,api-contracts}`, full `docs/` + Phase 2-9 roadmap plans | none | DONE (`@school360/{shared,api-contracts,validation}`, `docs/`, `typecheck/lint/build` pass) |
| M2 | Multi-Tenant DB, RLS, Storage & Local Harness | `supabase/migrations/*.sql`, `seed.sql`, `config.toml`, `tests/helpers/` (`embedded-postgres` + `:54321` local Supabase HTTP server), `tests/db/` RLS tests | M1 | IN_PROGRESS |
| M4 | Payment & Notification Provider Abstractions | `packages/integrations/**` (Paystack, MoMo, Bank, Manual; Email, SMS, WhatsApp, Push, In-app) + `tests/unit/**` (provider + shared + validation unit tests) | M1 | IN_PROGRESS |
| M3 | Auth, Tenant Resolution, RBAC, Audit & API | `apps/web` backend core (`lib/{supabase,auth,tenant,rbac,audit,security,storage}`, `middleware.ts`, `/api/v1/**`), `tests/integration/**`, `tests/security/**` | M1, M2, M4 | PLANNED |
| M5 | Web App Shell, Design System & Live DB Views | `apps/web` UI (`globals.css`, `(auth)/*`, `(dashboard)/*`, sidebar, topbar, RHF+Zod forms, TanStack Query, live DB views, branding) + build/lint/tsc gate | M1, M2, M3, M4 | PLANNED |
| E2E | E2E Testing Track (Parallel) | `TEST_INFRA.md`, `playwright.config.ts`, opaque-box Tier 1-4 test suite covering F01-F28, publishes `TEST_READY.md` | M1 (or parallel from `PROJECT.md`) | IN_PROGRESS |
| M7 | Final Milestone (E2E Pass + Tier 5 Hardening) | Phase 1: pass 100% of Unit, DB/RLS, Integration/Security & E2E Tiers 1-4 sequentially; Phase 2: Tier 5 white-box adversarial coverage & pentest hardening | M1, M2, M3, M4, M5, E2E | PLANNED |

---

## Interface Contracts

### 1. Workspace Package Contracts (`@school360/*`)
- `@school360/shared`:
  - `formatCurrencyGHS(amount: number | string, currency?: string): string` -> `GH₵ 1,250.00`
  - `normalizeGhanaPhone(input: string): string` -> `+233XXXXXXXXX`
  - `escapeLikePattern(input: string): string` -> escapes `\`, `%`, `_`
  - Typed Errors: `AppError` (status, code, details), `AuthorizationError` (`401`/`403`), `TenantAccessError` (`403 ERR_TENANT_ACCESS_DENIED`), `AccountSuspendedError` (`403 ERR_ACCOUNT_SUSPENDED`), `ProviderNotConfiguredError` (`503 ERR_PROVIDER_NOT_CONFIGURED`).
- `@school360/validation`:
  - Canonical Zod schemas for `loginSchema`, `forgotPasswordSchema`, `resetPasswordSchema`, `createInvitationSchema`, `acceptInvitationSchema`, `schoolSettingsSchema` (enforcing `/^#[0-9A-Fa-f]{6}$/` hex colors), `campusSchema`, `academicYearSchema`, `academicTermSchema`, `departmentSchema`, `classSchema`, `studentSchema`, `staffSchema`, `searchQuerySchema`, `paginationSchema`, `providerConfigSchema`, `serverEnvSchema`, `publicEnvSchema`.
- `@school360/api-contracts`:
  - `PermissionKey` union + `ALL_PERMISSIONS` array + `RoleKey` union (`platform_super_admin`, `platform_support`, `platform_billing`, `school_owner`, `school_admin`, `principal_head`, `bursar_accountant`, `registrar_admissions`, `teacher`, `class_teacher`, `librarian`, `hostel_warden`, `transport_officer`, `parent_guardian`, `student`).
  - `ApiSuccess<T>` & `ApiError` envelopes matching `spec_miner_survey_2` Section 6.2/6.3.
  - `TenantContext`: `{ userId: string; email: string; schoolId: string | null; schoolName: string | null; campusIds: string[]; roleKey: RoleKey | null; platformRoleKey: RoleKey | null; permissions: PermissionKey[]; membershipStatus: 'active' | 'suspended' | 'invited' | 'deactivated' | null }`.
- `@school360/integrations`:
  - `PaymentProviderRegistry.get(providerKey)` -> `PaymentProvider` (`validateConfig`, `healthCheck`, `initializePayment`, `verifyPayment`, `verifyWebhookSignature`).
  - `NotificationProviderRegistry.get(channel, providerKey?)` -> `NotificationProvider` (`validateConfig`, `healthCheck`, `send`, `sendBatch`).
  - Unconfigured providers MUST throw `ProviderNotConfiguredError` on `initializePayment`/`verifyPayment`/`send` (never returning fake success).

### 2. Server-Side Tenant, Auth & RBAC Contract (`apps/web/src/lib/*`)
- `getServerContext(options?: { request?: Request; requireSchool?: boolean })`:
  - Calls `supabase.auth.getUser()` (never `getSession()` alone).
  - Resolves `school_id` from `mm_active_school_id` `HttpOnly` cookie or `X-Active-School-Id` header verified against `school_memberships` (`status = 'active'`).
  - Checks `assertNoTenantTampering(requestOrBodySchoolId, resolvedSchoolId)`: rejects mismatch or unowned `school_id` with `403 ERR_TENANT_ACCESS_DENIED` + writes `audit_logs` (`security.tenant_tampering_attempt`).
- `requirePermission(ctx, permissionKey)` / `requireAnyPermission(ctx, keys[])` -> throws `AuthorizationError` (`403 ERR_FORBIDDEN`) if missing.
- `recordAuditEvent(input)` -> inserts append-only record via server-only admin/RLS client scrubbing secrets/passwords.

### 3. Database & RLS Contract (`supabase/migrations/*`)
- Every tenant-owned table has `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, UTC `created_at`/`updated_at`, `deleted_at`/`deleted_by`, `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY` (for client-accessible tables), and policies calling helper `app_is_school_member(school_id uuid)` / `app_has_permission(school_id uuid, perm text)`.
- `audit_logs` has `BEFORE UPDATE OR DELETE` trigger raising an exception (`audit_logs is immutable`).
- Private Storage buckets (`public = false`) enforce `storage.foldername(name)[1]` matching an active `school_id` membership for `auth.uid()`.

---

## Code Layout (Strict Write Ownership)

To allow safe parallel milestone execution without file conflicts:

| Path / Glob | Owner Milestone |
|---|---|
| `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.gitignore`, `.env.example`, `README.md` | M1 |
| `packages/shared/**` | M1 |
| `packages/validation/**` | M1 |
| `packages/api-contracts/**` | M1 |
| `docs/**` | M1 |
| `supabase/**` | M2 |
| `tests/helpers/**`, `tests/db/**` | M2 |
| `packages/integrations/**`, `tests/unit/**` | M4 |
| `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/next.config.ts`, `apps/web/eslint.config.mjs`, `apps/web/src/middleware.ts`, `apps/web/src/lib/**`, `apps/web/src/app/api/**` | M3 |
| `tests/integration/**`, `tests/security/**` | M3 |
| `apps/web/tailwind.config.ts`, `apps/web/components.json`, `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/(auth)/**`, `apps/web/src/app/(dashboard)/**`, `apps/web/src/components/**`, `apps/web/src/hooks/**` | M5 |
| `TEST_INFRA.md`, `TEST_READY.md`, `playwright.config.ts`, `tests/e2e/**` | E2E Testing Track |
| Cross-cutting fixes / Tier 5 adversarial tests (`tests/adversarial/**` + targeted bugfixes) | M7 |
