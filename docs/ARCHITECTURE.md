# System Architecture: MasterMade School360

**Owner:** Master Made Enterprise Ltd  
**Primary Market:** Ghana (international expansion ready)  
**Phase Scope:** Phase 1 Foundation + Structural Rails for Phases 2-9  

---

## 1. Platform Overview & Design Goals

MasterMade School360 is a commercial-grade, multi-tenant School Management ERP and SaaS platform engineered for Ghanaian educational institutions (Pre-School/KG, Basic, Senior High School, TVET, Combined, and International schools) with built-in multi-currency, multi-curriculum, and multi-region localization for international expansion.

### Core Architectural Invariants

1. **Zero-Trust Server-Side Tenancy:** Active `school_id` is resolved strictly on the server from an `HttpOnly` cookie (`mm_active_school_id`) or verified API header (`X-Active-School-Id`) cross-checked against PostgreSQL `school_memberships`. Client-supplied `school_id` parameters in request bodies or query strings are never trusted to switch or broaden tenant scope; mismatches trigger `403 ERR_TENANT_ACCESS_DENIED` and write an immutable security audit event.
2. **Defense-in-Depth PostgreSQL Row Level Security (RLS):** Every tenant-owned table enforces `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with helper functions bound to `auth.uid()` and verified active school membership.
3. **Strict Secret Isolation:** `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, `APP_ENCRYPTION_KEY`, and all payment/notification provider secrets reside exclusively in `server-only` backend modules and are never exposed via `NEXT_PUBLIC_*` variables or client bundles.
4. **Dual-Client Web + Flutter API Parity:** Next.js App Router (`apps/web`) serves both the SSR/RSC web shell and stateless `/api/v1/*` JSON contracts designed for future Flutter Android/iOS mobile clients (no Flutter application code is scaffolded in Phase 1).
5. **Explicit Provider Failure Over Fake Successes:** Payment (`Paystack`, `MTN MoMo`, `Telecel Cash`, `AT Money`, `Bank Transfer`, `Manual`) and notification (`Email`, `SMS`, `WhatsApp`, `Push`, `In-app`) integrations fail explicitly with `NOT_CONFIGURED` / `503 ERR_PROVIDER_NOT_CONFIGURED` when credentials are absent.

---

## 2. Monorepo Topology (`pnpm` + `turbo`)

MasterMade School360 uses a `pnpm@12.4.2` + `turbo@^2.11.13` monorepo running on Node.js `>= 22.12.0` (verified on `v24.19.0`).

```text
d:\School\
├── apps/
│   └── web/                      # Next.js App Router web shell & /api/v1/* REST API
├── packages/
│   ├── shared/                   # @school360/shared (pure TS constants, formatters, errors)
│   ├── api-contracts/            # @school360/api-contracts (DTOs, envelopes, RBAC, nav manifest)
│   ├── validation/               # @school360/validation (canonical Zod schemas & env parsers)
│   └── integrations/             # @school360/integrations (payment & notification providers)
├── supabase/
│   ├── config.toml               # Supabase project & storage bucket config
│   ├── seed.sql                  # Local/staging multi-tenant demo schools & test users
│   └── migrations/               # Ordered PostgreSQL DDL, RLS & storage migrations
├── docs/                         # Architecture, DB, API, Security (Act 843), Deployment, Roadmap
└── tests/                        # Unit, DB/RLS, Integration, Security & Playwright E2E suites
```

### Package Dependency Graph (Acyclic)

```text
@school360/shared          (deps: none)
       ^
       |
@school360/api-contracts   (deps: @school360/shared)
       ^
       | (+ @school360/shared)
@school360/validation      (deps: @school360/shared, @school360/api-contracts, zod)
       ^
       |
@school360/integrations    (deps: @school360/shared, @school360/validation)
       ^
       |
apps/web                   (deps: all @school360/* packages)
```

### Build & Binary Safety (`pnpm 12.4.2`)

`pnpm-workspace.yaml` uses the `allowBuilds` map to permit only verified prebuilt binary packages (`embedded-postgres`, `@embedded-postgres/windows-x64`, `esbuild`, `sharp`, `@tailwindcss/oxide`, `unrs-resolver`) without requiring native `node-gyp` C++ compilation on Windows or CI runners.

### Workspace Write Ownership Matrix

| Path / Glob | Owner Milestone | Purpose |
|---|---|---|
| `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.gitignore`, `.env.example`, `README.md` | M1 | Monorepo root config & quality gates |
| `packages/shared/**`, `packages/api-contracts/**`, `packages/validation/**`, `docs/**` | M1 | Pure TS contracts, schemas & documentation |
| `supabase/**`, `tests/helpers/**`, `tests/db/**` | M2 | SQL migrations, RLS policies & local PG harness |
| `packages/integrations/**`, `tests/unit/**` | M4 | Provider abstractions & unit test suite |
| `apps/web/src/lib/**`, `apps/web/src/middleware.ts`, `apps/web/src/app/api/**`, `tests/integration/**`, `tests/security/**` | M3 | Server auth, tenant resolver, RBAC & REST API |
| `apps/web/src/app/(auth)/**`, `apps/web/src/app/(dashboard)/**`, `apps/web/src/components/**`, `apps/web/src/hooks/**` | M5 | Design system, app shell & live DB views |
| `TEST_INFRA.md`, `TEST_READY.md`, `playwright.config.ts`, `tests/e2e/**` | E2E | Opaque-box Playwright E2E suite |
| `tests/adversarial/**` + targeted cross-cutting fixes | M7 | Final verification & pentest hardening |

---

## 3. Multi-Tenant Hierarchy & Scoping Model

```text
Master Made Enterprise Ltd (platform_organizations)
 └── School (schools - tenant root: school_id)
      ├── School Subscriptions (school_subscriptions -> subscription_plans)
      ├── Campus / Branch (campuses)
      ├── Academic Year (academic_years)
      │    └── Academic Term (academic_terms)
      ├── Department (departments)
      └── Class / Form (classes)
           ├── Staff (staff)
           └── Students (students) <---> Guardians (guardian_students)
```

### Platform Scope vs. Tenant Scope

1. **Platform Scope (`platform_memberships`):** Covers `platform_super_admin`, `platform_support`, and `platform_billing`. Platform members operate in `/platform/*` and `/api/v1/platform/*` for tenant provisioning, subscription governance, and cross-tenant platform audit. Platform privileges never implicitly masquerade as unverified tenant mutations.
2. **Tenant Scope (`school_memberships`):** Covers 12 school roles (`school_owner`, `school_admin`, `principal_head`, `bursar_accountant`, `registrar_admissions`, `teacher`, `class_teacher`, `librarian`, `hostel_warden`, `transport_officer`, `parent_guardian`, `student`). Every membership is bound to a single `school_id`, optionally constrained to specific `campus_ids uuid[]`.
3. **Multi-School Identity:** A single `auth.users` / `profiles` user can belong to multiple schools with completely independent roles (for example, `teacher` at Accra Ridge Academy and `parent_guardian` at Kumasi Royal International School). Switching schools updates the active context without altering permissions in other schools.

---

## 4. Authentication & Server-Side Tenant Resolution Flow

```text
Client (Web Browser or Future Flutter Mobile App)
  │
  │ 1. Request:
  │    - Web: @supabase/ssr auth cookies + HttpOnly `mm_active_school_id`
  │    - API: `Authorization: Bearer <jwt>` + `X-Active-School-Id: <uuid>`
  ▼
Next.js Middleware / Route Handler / Server Component
  │
  │ 2. `await supabase.auth.getUser()` (NEVER trusts `getSession()` alone)
  │    └─ Invalid/missing JWT ──────────────────────────► 401 ERR_UNAUTHORIZED / redirect /login
  │
  │ 3. Check `profiles.account_status === 'active'`
  │    └─ Suspended/deactivated ────────────────────────► 403 ERR_ACCOUNT_SUSPENDED / /suspended
  │
  │ 4. Resolve candidate `school_id`:
  │    - API header `X-Active-School-Id` OR Web cookie `mm_active_school_id`
  │    - Fallback ONLY when omitted: `is_default = true` / earliest active membership
  │
  │ 5. Verify `school_memberships.status = 'active'` AND `schools.status IN ('trial', 'active')`
  │    └─ Membership suspended / missing ───────────────► 403 ERR_ACCOUNT_SUSPENDED or ERR_TENANT_ACCESS_DENIED
  │
  │ 6. `assertNoTenantTampering(bodyOrQuerySchoolId, resolvedSchoolId)`
  │    └─ Mismatch or unauthorized `school_id` ─────────► 403 ERR_TENANT_ACCESS_DENIED
  │                                                       + write `audit_logs` (`security.tenant_tampering_attempt`)
  │
  │ 7. `requirePermission(ctx, permissionKey)` (default deny)
  │    └─ Permission absent ────────────────────────────► 403 ERR_FORBIDDEN
  ▼
PostgreSQL Execution (User-scoped client with RLS OR verified server-only client scoped by `ctx.schoolId`)
```

---

## 5. Dual-Client Architecture (Next.js Web BFF + Flutter API Gateway)

`apps/web` serves two client surfaces from a single codebase and shared contract layer:

1. **Web Shell (Next.js App Router + React 19):**
   - Server Components (`RSC`) query data via verified server context and render zero-leakage initial views.
   - Interactive workflows use React Hook Form + `@school360/validation` Zod resolvers and TanStack Query v5.
   - Visual system applies `Plus Jakarta Sans` + `JetBrains Mono`, matte `#F8FAFC` / `#EEF2F6` surfaces, crisp `#FFFFFF` cards, per-school `#RRGGBB` hex-validated branding converted server-side to HSL tokens, and selective soft-UI accents (`.neu-track`, `.neu-pill`, `.neu-medallion`) without gratuitous gradients or glassmorphism.
2. **Mobile & External API Gateway (`/api/v1/*`):**
   - Stateless JSON REST endpoints returning canonical `ApiSuccess<T>` / `ApiError` envelopes.
   - Accepts `Authorization: Bearer <supabase_access_jwt>` + `X-Active-School-Id`, `X-Request-Id`, `X-Client-Platform` (`web` | `flutter_android` | `flutter_ios`), `X-Client-Version`, and `Idempotency-Key`.
   - Supports deterministic keyset cursor pagination and `?updated_since=<ISO8601>&include_deleted=true` delta sync for future Flutter Drift/SQLite offline reconciliation.
   - **Phase 1 Boundary:** No Flutter project files or Dart code are scaffolded in Phase 1. Phase 9 builds the Flutter mobile client against these documented and tested contracts.

---

## 6. Local Non-Docker Dev/Test Architecture vs. Supabase Cloud

Because local Windows environments may lack Docker Desktop, WSL2 virtualization, or system `psql`, MasterMade School360 separates standard SQL migrations from the local test runtime:

| Aspect | Production / Docker (`supabase start`) | Local Non-Docker Test Harness (`embedded-postgres`) |
|---|---|---|
| PostgreSQL Engine | Managed Supabase PG 16/17 or Docker PG | Native user-space `postgres.exe` via `embedded-postgres` (`@embedded-postgres/windows-x64`) on port `54322` |
| Auth & JWT Service | Supabase GoTrue (`/auth/v1`) | `tests/helpers/local-supabase-server.ts` on `:54321` issuing real `HS256` JWTs backed by `auth.users` |
| REST / PostgREST | Supabase PostgREST (`/rest/v1`) | `:54321` SQL gateway executing queries inside transactions with `SET LOCAL ROLE authenticated` + `set_config('request.jwt.claims', ...)` so **real PostgreSQL RLS runs** |
| Private Storage | Supabase Storage (`/storage/v1`) | Local disk store (`.local-supabase/storage`) with HMAC-signed URLs + `storage.objects` RLS checks |
| SQL Migrations | `supabase/migrations/*.sql` via `supabase db push` | Same `supabase/migrations/*.sql` applied verbatim after `tests/helpers/supabase-pg-bootstrap.sql` |

**Invariant:** `supabase/migrations/*.sql` contains zero test-only hacks and remains 100% compatible with hosted Supabase Cloud and `supabase db push`.

---

## 7. Provider Plugin Architecture (`packages/integrations`)

External payment and notification providers follow a strict Registry + Interface pattern:

- **`PaymentProviderRegistry`**: Resolves `paystack`, `mtn_momo`, `telecel_cash`, `at_money`, `bank_transfer`, and `manual` implementations of `PaymentProvider` (`validateConfig`, `healthCheck`, `initializePayment`, `verifyPayment`, `verifyWebhookSignature`).
- **`NotificationProviderRegistry`**: Resolves `email` (`resend`, `smtp`), `sms` (`hubtel_sms`, `arkesel_sms`), `whatsapp` (`meta_whatsapp`), `push` (`fcm_push`), and `in_app` (`db_in_app`) implementations of `NotificationProvider` (`validateConfig`, `healthCheck`, `send`, `sendBatch`).
- **Unconfigured Behavior:** Missing environment credentials or `is_enabled = false` returns `NOT_CONFIGURED` from `healthCheck()` and throws `ProviderNotConfiguredError` (`503 ERR_PROVIDER_NOT_CONFIGURED`) on transaction/send operations (logging `failed_not_configured` for notification deliveries). Only `db_in_app` persists directly to the database without external credentials.

---

## 8. Architectural Decision Records (ADRs)

| ADR ID | Decision | Rationale | Consequences |
|---|---|---|---|
| ADR-001 | Resolve active `school_id` strictly server-side from `HttpOnly` cookie / verified `X-Active-School-Id` header | Prevents horizontal IDOR and client payload `school_id` tampering | Client apps must switch schools via `POST /api/v1/auth/switch-school` or header |
| ADR-002 | Use `embedded-postgres` + `:54321` local HTTP harness when Docker is absent | Runs genuine PostgreSQL RLS, triggers, and JWT auth on constrained Windows hosts | Requires `tests/helpers/supabase-pg-bootstrap.sql` for `auth`/`storage` stubs in local tests |
| ADR-003 | Enforce `NUMERIC(14,2)` + ISO-4217 `CHAR(3)` for all financial columns | Eliminates IEEE-754 floating-point rounding drift in school fees and payroll | Paystack pesewa integers (`* 100`) converted deterministically at adapter boundary |
| ADR-004 | Validate school brand colors as `#RRGGBB` hex and convert to HSL server-side | Prevents CSS injection in dynamic `<style>` / CSS custom properties | Restricted to solid hex brand primary/accent values with WCAG contrast check |
| ADR-005 | Share `/api/v1/*` contracts in `@school360/api-contracts` + `@school360/validation` | Guarantees Web BFF and future Flutter mobile apps consume identical DTOs and schemas | Requires `snake_case` wire payloads across API routes and Zod form schemas |
