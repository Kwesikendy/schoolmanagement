# MasterMade School360

Commercial-grade, multi-tenant school management ERP/SaaS platform for Master Made Enterprise Ltd (primary market: Ghana, international expansion ready).

## Prerequisites

- **OS:** Windows 11 (or macOS / Linux)
- **Node.js:** `>= 22.12.0` (verified on `v24.19.0`)
- **Package Manager:** `pnpm@12.4.2` (`pnpm -v`)
- **Git:** `>= 2.40`
- **Browsers (for E2E):** Google Chrome or Microsoft Edge (Playwright)

> **Note for Windows Developers without Docker:**
> Docker Desktop and `supabase start` are optional. Local database, Row Level Security (RLS), Auth, Storage, and E2E verification run completely in user-space using `embedded-postgres` (`@embedded-postgres/windows-x64`) and the local Supabase-compatible HTTP test runtime (`http://127.0.0.1:54321`).

## Monorepo Structure

| Path | Purpose |
|---|---|
| `apps/web` | Next.js App Router web shell and `/api/v1/*` REST endpoints |
| `packages/shared` | Pure TS constants, Ghana formatters (`GH₵`, `+233`), typed errors |
| `packages/validation` | Canonical Zod schemas shared across forms, APIs, and env checks |
| `packages/api-contracts` | Versioned `/api/v1/*` DTOs, envelopes, RBAC keys (Flutter-ready) |
| `packages/integrations` | Credential-ready Payment and Notification provider abstractions |
| `supabase/` | Versioned PostgreSQL migrations, RLS policies, buckets, and seed SQL |
| `docs/` | Architecture, Database, API, Security (Act 843), Deployment, Phase 2-9 plans |
| `tests/` | Unit, DB/RLS, Integration, Security, and Playwright E2E test suites |

## Quick Start

### 1. Install Dependencies

```powershell
pnpm install
```

`pnpm-workspace.yaml` uses `allowBuilds` to permit only verified prebuilt binaries (`embedded-postgres`, `@embedded-postgres/windows-x64`, `esbuild`, `sharp`, `@tailwindcss/oxide`, `unrs-resolver`) without native `node-gyp` C++ compilation.

### 2. Configure Environment

```powershell
Copy-Item .env.example .env.local
```

Choose one database/Supabase mode in `.env.local`:

- **Mode A - Local Embedded Postgres (Self-Contained, No Docker):**
  Keep `LOCAL_SUPABASE_MODE=embedded`, `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, and `EMBEDDED_PG_PORT=54322`. Test harnesses and local verification scripts automatically initialize PostgreSQL under `.embedded-postgres/`, apply `supabase/migrations/*.sql`, and start the local `:54321` Auth/REST/Storage runtime.
- **Mode B - Hosted Supabase Cloud (or Docker `supabase start`):**
  Set `LOCAL_SUPABASE_MODE=external` and populate `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and `DATABASE_URL` from your Supabase project settings. Apply migrations cleanly with `supabase db push` (or via your CI/Postgres migration runner).

### 3. Run Quality & Test Suites

```powershell
# TypeScript, Lint, and Production Build
pnpm typecheck
pnpm lint
pnpm build

# Development Server (apps/web on http://localhost:3000)
pnpm dev

# Automated Verification Suites
pnpm test:unit          # Unit tests (shared, validation, provider abstractions)
pnpm test:db            # PostgreSQL migrations & cross-tenant RLS isolation
pnpm test:integration   # Auth, tenant resolution, RBAC & API endpoints
pnpm test:security      # Cross-tenant tampering, storage & pentest checks
pnpm test:e2e           # Playwright Phase 1 end-to-end suite
```

## Documentation Index

- [System Architecture](docs/ARCHITECTURE.md)
- [Database Schema, RLS & Storage](docs/DATABASE.md)
- [REST API Contracts (Web & Flutter)](docs/API.md)
- [Security & Ghana Act 843 Compliance](docs/SECURITY.md)
- [Deployment & Operations Runbook](docs/DEPLOYMENT.md)
- [Phases 2-9 Master Roadmap](docs/PHASE_2_TO_9_ROADMAP.md)

## Security & Secret Handling

- **Never** commit `.env`, `.env.local`, `.pem`, `.key`, `.cert`, or `credentials.json`.
- **Never** prefix `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `APP_ENCRYPTION_KEY`, or payment/notification credentials with `NEXT_PUBLIC_`.
- Payment (`Paystack`, `MTN MoMo`, `Telecel Cash`, `AT Money`, `Bank Transfer`, `Manual`) and notification (`Email`, `SMS`, `WhatsApp`, `Push`) providers are **unconfigured by default** and fail explicitly with `ERR_PROVIDER_NOT_CONFIGURED` until real credentials are supplied.
