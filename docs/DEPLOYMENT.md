# Deployment, Migrations, Provider Onboarding & Operations Runbook

**Runtime:** Node.js `>= 22.12.0` (`v24.19.0` verified), `pnpm@12.4.2`, Next.js App Router (`apps/web`)  
**Database:** PostgreSQL 16/17 (Supabase Cloud or local `embedded-postgres` + `:54321` test harness)  

---

## 1. Deployment Topologies

| Environment | Web Hosting | Database, Auth & Storage | Intended Use |
|---|---|---|---|
| **Production** | Vercel (or Node 24 container behind TLS reverse proxy) | **Supabase Cloud** (`af-south-1` or nearest low-latency EU/Africa region) | Live multi-tenant school operations |
| **Staging / Preview** | Dedicated staging deployment | Dedicated staging Supabase project (never shared with prod DB or keys) | Pre-release QA, migration dry-runs & E2E |
| **Local (No Docker / Windows CI)** | `pnpm dev` (`http://localhost:3000`) | `embedded-postgres` (`:54322`) + `tests/helpers/local-supabase-server.ts` (`:54321`) | Self-contained local dev & automated suites without Docker |
| **Local (Docker Available)** | `pnpm dev` (`http://localhost:3000`) | `supabase start` using identical `supabase/migrations/*.sql` | Docker-based local Supabase stack |

---

## 2. Environment Variables & Secret Management

Reference `.env.example` in the repository root. Application variables are validated at startup via `@school360/validation` (`publicEnvSchema` and `serverEnvSchema`); `PORT` and local test-harness variables (`EMBEDDED_PG_*`, `LOCAL_SUPABASE_PORT`, `LOCAL_SUPABASE_URL`, `LOCAL_SUPABASE_STORAGE_DIR`) are consumed directly by the Node/Next.js process and `tests/helpers/` harness rather than `serverEnvSchema`.

| Group | Variables | Visibility | Rotation Policy |
|---|---|---|---|
| **App & Locale** | `NODE_ENV`, `PORT`, `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DEFAULT_LOCALE` (`en-GH`), `NEXT_PUBLIC_DEFAULT_CURRENCY` (`GHS`), `NEXT_PUBLIC_DEFAULT_TIMEZONE` (`Africa/Accra`) | Public (`NEXT_PUBLIC_*`) | Non-secret |
| **Supabase Public** | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (`NEXT_PUBLIC_*`) | Rotate anon key on compromise |
| **Supabase Server** | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, `DIRECT_DATABASE_URL` | **SERVER-ONLY** | Every 90 days (dual-key window) |
| **Local Harness** | `LOCAL_SUPABASE_MODE` (`embedded` \| `external`), `EMBEDDED_PG_*`, `LOCAL_SUPABASE_*` | Local dev/test only (harness-only except `LOCAL_SUPABASE_MODE`) | Ephemeral test secrets |
| **Security & Act 843** | `APP_ENCRYPTION_KEY` (32-byte), `ALLOWED_ORIGINS`, `RATE_LIMIT_DRIVER` (`memory` \| `upstash`), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `PRIVACY_DPO_EMAIL`, `PRIVACY_DATA_RESIDENCY_REGION` | **SERVER-ONLY** (except region/driver) | Every 90 days |
| **Payment Providers** | `PAYSTACK_*`, `MTN_MOMO_*`, `TELECEL_CASH_*`, `AT_MONEY_*` | **SERVER-ONLY** | Every 90 days or on staff turnover |
| **Notification Providers** | `EMAIL_PROVIDER`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `RESEND_API_KEY`, `SMTP_*`, `SMS_PROVIDER`, `HUBTEL_*`, `ARKESEL_*`, `WHATSAPP_*`, `FCM_*` | **SERVER-ONLY** | Every 90 days |

**Strict Secret Rules:**
1. Never commit `.env`, `.env.local`, `.pem`, `.key`, `.cert`, or `credentials.json`.
2. Never prefix `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `APP_ENCRYPTION_KEY`, or provider secrets with `NEXT_PUBLIC_`.
3. Leave payment and notification secrets blank until real credentials are provisioned; unconfigured providers fail explicitly (`503 ERR_PROVIDER_NOT_CONFIGURED`).

---

## 3. Build, Migration & Seed Workflow

### CI / Release Pipeline Commands

```powershell
# 1. Clean dependency installation (enforces pnpm 12 allowBuilds & lockfile)
pnpm install --frozen-lockfile

# 2. Static quality gates
pnpm typecheck
pnpm lint

# 3. Unit, DB/RLS, Integration, and Security verification
pnpm test:unit
pnpm test:db
pnpm test:integration
pnpm test:security

# 4. Production build
pnpm build

# 5. Database migration deployment (Supabase Cloud / external PG)
supabase db push

# 6. End-to-end verification
pnpm test:e2e
```

### Seed Separation Rule

- **Migrations (`0008_seed_system_rbac.sql`)**: Idempotently seed ONLY global system data required in production (`platform_organizations` for Master Made Enterprise Ltd, 15 system `roles`, 53 canonical `permissions`, and `role_permissions`).
- **`supabase/seed.sql`**: Contains demo/test schools (`Accra Ridge Academy`, `Kumasi Royal International School`) and test accounts **exclusively** for local development, staging, and automated RLS/E2E verification. Never run `supabase/seed.sql` against production!

---

## 4. External Provider Credential Onboarding Guide (9 Integrations)

After populating environment secrets or school-level `payment_provider_configs` / `notification_provider_configs`, verify readiness in **Settings > Integrations** (`/settings/integrations`) or via `POST /api/v1/integrations/providers/:type/:key/health`.

### 4.1 Payment Providers (`packages/integrations`)

| Provider | Required Credentials / Setup | Webhook / Callback Endpoint | Verification Check |
|---|---|---|---|
| **Paystack** | `PAYSTACK_PUBLIC_KEY` (`pk_*`), `PAYSTACK_SECRET_KEY` (`sk_*`), `PAYSTACK_WEBHOOK_SECRET`, `PAYSTACK_BASE_URL` | `/api/v1/payments/webhooks/paystack` (HMAC SHA-512 `x-paystack-signature`) | Validates `pk_`/`sk_` prefixes & webhook secret presence |
| **MTN MoMo (Ghana)** | `MTN_MOMO_ENV` (`sandbox` \| `production`), `MTN_MOMO_API_USER` (UUID), `MTN_MOMO_API_KEY`, `MTN_MOMO_SUBSCRIPTION_KEY`, `MTN_MOMO_CALLBACK_URL` | `/api/v1/payments/webhooks/mtn_momo` | Validates UUID user + API/subscription keys |
| **Telecel Cash (Ghana)** | `TELECEL_CASH_MERCHANT_ID`, `TELECEL_CASH_API_KEY`, `TELECEL_CASH_API_SECRET`, `TELECEL_CASH_CALLBACK_URL` | `/api/v1/payments/webhooks/telecel_cash` | Validates merchant ID, key, secret & HTTPS callback |
| **AT Money (Ghana)** | `AT_MONEY_MERCHANT_ID`, `AT_MONEY_API_KEY`, `AT_MONEY_API_SECRET`, `AT_MONEY_CALLBACK_URL` | `/api/v1/payments/webhooks/at_money` | Validates merchant ID, key, secret & HTTPS callback |
| **Bank Transfer** | School-level `payment_provider_configs.config_public` (`bank_name`, `account_name`, `account_number`, `branch`, `swift_code`) | Bursar verification (`manual-verify`) | Validated via `bankTransferConfigSchema` |
| **Manual Receipting** | School-level `payment_provider_configs` (`is_enabled`, `allowed_methods`, `require_receipt_number`) | Bursar manual entry | Enabled per school policy |

### 4.2 Notification Providers (`packages/integrations`)

| Channel / Provider | Required Credentials / Setup | Compliance / Carrier Notes |
|---|---|---|
| **Email (Resend)** | `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` (`re_*`), `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME` | Configure SPF, DKIM & DMARC records on sending domain |
| **Email (SMTP)** | `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `EMAIL_FROM_ADDRESS` | Prefer TLS (`465`/`587`) |
| **SMS (Hubtel Ghana)** | `SMS_PROVIDER=hubtel_sms`, `HUBTEL_CLIENT_ID`, `HUBTEL_CLIENT_SECRET`, `HUBTEL_SENDER_ID` | Register alphanumeric Sender ID (max 11 chars) with Ghana NCA / Hubtel |
| **SMS (Arkesel Ghana)** | `SMS_PROVIDER=arkesel_sms`, `ARKESEL_API_KEY`, `ARKESEL_SENDER_ID` | Register alphanumeric Sender ID (max 11 chars) |
| **WhatsApp (Meta Cloud API)** | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_VERIFY_TOKEN` | Pre-approve utility/fee/attendance templates in Meta Business Manager |
| **Push (FCM)** | `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | Service account JSON private key stored server-only; Phase 9 mobile target |
| **In-App (`db_in_app`)** | None (persists directly to PostgreSQL `notifications` table) | Active by default (`READY`) |

---

## 5. Monitoring, Backups & Disaster Recovery

1. **Structured Logging:** Backend routes emit structured JSON logs containing `request_id`, `school_id`, `actor_id`, `route`, `status_code`, and `duration_ms`. All payloads pass through `redactSensitiveKeys()`; zero PII or credentials are logged.
2. **Health & Security Alerting:**
   - Poll `GET /api/v1/health` for uptime monitoring.
   - Monitor `audit_logs` for `severity = 'critical'` or spikes in `security.tenant_tampering_attempt` and `auth.login_failed`.
3. **Backups & Recovery Targets:**
   - **Database:** Enable Supabase Point-in-Time Recovery (PITR) + daily encrypted PostgreSQL snapshots.
   - **Storage:** Enable cross-zone object replication for private buckets (`school-branding`, `student-documents`, `staff-documents`, `finance-receipts`, `exports-reports`).
   - **Objectives:** **RPO <= 1 hour** (with WAL PITR) and **RTO <= 4 hours**.
   - **Quarterly Restore Drill:** Restore latest encrypted snapshot into an isolated staging project, re-run `pnpm test:db` (RLS verification) and `GET /api/v1/health`, and record drill sign-off.
