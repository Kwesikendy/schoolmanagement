# Phase 4 Specification: Finance, Fee Structures, Paystack/MoMo & Accounting

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phase 1 (`payment_provider_configs`, `payment_transactions`, `finance-receipts` bucket), Phase 2 (`students`), Phase 3 (`academic_terms`).
- **Business Objectives:** Implement school fee catalogs, termly batch invoicing, scholarship/discount rules, multi-channel fee collection (Paystack, MTN MoMo, Telecel Cash, AT Money, Bank Transfer, Manual cash/cheque), double-entry general ledger integrity, and expense management using strict `NUMERIC(14,2)` precision.

---

## 2. Database Schema Additions & Alterations

All 11 new tables enforce `school_id`, UTC timestamps, soft-delete (except immutable financial `receipts`/`journal_entries` which use explicit reversal/voiding rather than deletion), and `NUMERIC(14,2)` money columns:

1. **`fee_categories`:** `id`, `school_id`, `code varchar(24)`, `name varchar(120)` (Tuition, PTA, Boarding, Feeding, ICT, Exam), `is_statutory boolean DEFAULT false`. Partial unique `(school_id, code) WHERE deleted_at IS NULL`.
2. **`fee_structures`:** `id`, `school_id`, `academic_term_id FK`, `class_id uuid NULL REFERENCES classes(id)`, `boarding_status varchar(16) NULL CHECK (boarding_status IN ('day','boarding'))`, `name varchar(120)`, `currency CHAR(3) DEFAULT 'GHS'`, `status varchar(16) DEFAULT 'active'`.
3. **`fee_structure_items`:** `id`, `school_id`, `fee_structure_id FK ON DELETE CASCADE`, `fee_category_id FK`, `amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0)`, `is_optional boolean DEFAULT false`.
4. **`discounts_scholarships`:** `id`, `school_id`, `student_id FK`, `academic_term_id FK`, `name varchar(120)`, `discount_type varchar(16) CHECK (discount_type IN ('percentage','fixed_amount'))`, `value NUMERIC(14,2) NOT NULL CHECK (value > 0)`, `approved_by uuid REFERENCES profiles(id)`.
5. **`invoices`:** `id`, `school_id`, `student_id FK`, `academic_term_id FK`, `invoice_number varchar(40)`, `currency CHAR(3) DEFAULT 'GHS'`, `subtotal NUMERIC(14,2) NOT NULL`, `discount_total NUMERIC(14,2) NOT NULL DEFAULT 0`, `total_amount NUMERIC(14,2) NOT NULL`, `amount_paid NUMERIC(14,2) NOT NULL DEFAULT 0`, `balance_due NUMERIC(14,2) GENERATED ALWAYS AS (total_amount - amount_paid) STORED`, `due_date date`, `status varchar(20) CHECK (status IN ('draft','issued','partially_paid','paid','overdue','voided'))`. Partial unique `(school_id, invoice_number) WHERE deleted_at IS NULL`.
6. **`invoice_items`:** `id`, `school_id`, `invoice_id FK ON DELETE CASCADE`, `fee_category_id FK`, `description text`, `amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0)`.
7. **`receipts`:** `id`, `school_id`, `invoice_id FK`, `payment_transaction_id FK`, `receipt_number varchar(40) NOT NULL`, `amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)`, `currency CHAR(3) DEFAULT 'GHS'`, `issued_by uuid REFERENCES profiles(id)`, `issued_at timestamptz NOT NULL DEFAULT now()`, `pdf_asset_id uuid NULL REFERENCES file_assets(id)`, `voided_at timestamptz`, `void_reason text`. Unique `(school_id, receipt_number)`.
8. **`ledger_accounts`:** `id`, `school_id`, `code varchar(24)`, `name varchar(120)`, `account_type varchar(16) CHECK (account_type IN ('asset','liability','equity','revenue','expense'))`. Partial unique `(school_id, code) WHERE deleted_at IS NULL`.
9. **`journal_entries`:** `id`, `school_id`, `entry_number varchar(40)`, `entry_date date`, `reference_type varchar(40)`, `reference_id uuid`, `description text`, `posted_by uuid REFERENCES profiles(id)`, `created_at`.
10. **`journal_lines`:** `id`, `school_id`, `journal_entry_id FK ON DELETE CASCADE`, `ledger_account_id FK`, `debit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0)`, `credit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0)` (`CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))`). Deferred constraint trigger validates `SUM(debit) = SUM(credit)` per `journal_entry_id`.
11. **`expenses`:** `id`, `school_id`, `campus_id FK NULL`, `ledger_account_id FK`, `vendor_name varchar(160)`, `description text`, `amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)`, `currency CHAR(3) DEFAULT 'GHS'`, `incurred_on date NOT NULL`, `status varchar(24) CHECK (status IN ('pending_approval','approved','paid','rejected'))`, `approved_by uuid REFERENCES profiles(id)`, `attachment_asset_id uuid NULL REFERENCES file_assets(id)`.

---

## 3. RLS Policies & Storage Bucket Usage

- **School-Wide Finance Isolation:** Only `school_owner`, `bursar_accountant` (plus read-only summary for `principal_head`) can `SELECT` school-wide `invoices`, `receipts`, `ledger_accounts`, `journal_entries`, and `expenses`. Classroom teachers, librarians, and transport staff have zero access to financial records.
- **Guardian Ward Scope:** `parent_guardian` can `SELECT` `invoices` and `receipts` and initiate `payment_transactions` **ONLY** for students linked via `app_is_guardian_of(school_id, student_id)`.
- **Private Storage (`finance-receipts`):** Receipt PDFs and scanned bank deposit slips live in `{school_id}/receipt/{tx_id}/{uuid}_{filename}` with signed URLs (`60-300s`).

---

## 4. RBAC Permissions & Role Assignments

- `finance.view`: `school_owner`, `school_admin`, `principal_head`, `bursar_accountant`, `parent_guardian` (ward-scoped).
- `finance.setup`: `school_owner`, `school_admin`, `bursar_accountant`.
- `finance.collect`: `school_owner`, `bursar_accountant`, `parent_guardian` (online checkout for own wards).
- `finance.reconcile`: `school_owner`, `bursar_accountant`.
- `finance.expenses.manage`: `school_owner`, `bursar_accountant`.

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

- `GET/POST /api/v1/finance/fee-categories`, `/api/v1/finance/fee-structures`
- `GET/POST /api/v1/finance/invoices` (delta-sync supported for Parent mobile app) & `POST /api/v1/finance/invoices/generate-batch` (`Idempotency-Key`)
- `POST /api/v1/payments/initialize` (`finance.collect`, mandatory `Idempotency-Key`; calls `PaymentProviderRegistry.get(...)`)
- `POST /api/v1/payments/webhooks/:provider` (unauthenticated external webhook; verified strictly by provider HMAC signature and raw body)
- `POST /api/v1/payments/manual-verify` (`finance.reconcile`, verifies bank slip / cash receipt & generates balanced `journal_entries`)
- `GET /api/v1/finance/receipts`, `/api/v1/finance/ledger`, `/api/v1/finance/expenses`, `/api/v1/finance/reports/arrears-aging`.

---

## 6. Web App UI Routes & Component Architecture

- `/finance`: Live `GH₵` KPI summary (Total Billed, Collected, Outstanding Arrears, Collection Rate with `tabular-nums`).
- `/finance/fee-structures`: Fee category & termly fee structure builder (day vs boarding splits).
- `/finance/invoices`: Batch term invoice generator + individual student invoice drawer.
- `/finance/collect`: Bursar cashier desk for manual cash/cheque/bank-slip recording and online checkout links.
- `/finance/reconciliation`: Pending payment verification queue and webhook settlement log.
- `/finance/expenses` & `/finance/ledger`: Expense approval workflow and balanced Trial Balance / General Ledger viewer.
- `/finance/reports`: Arrears aging buckets (0-30, 31-60, 61-90, 90+ days).

---

## 7. Ghana & International Domain Business Logic

1. **Pesewa Integer Conversion:** Paystack transactions convert `NUMERIC(14,2)` GHS amounts to exact integer pesewas via `Math.round(Number(amount) * 100)` to eliminate floating-point artifacts.
2. **Ghana Payment Rails:** Supports Paystack (Card + MoMo checkout), direct MTN MoMo, Telecel Cash, AT Money request-to-pay, Ghana commercial bank deposit slips, and Bursar manual receipting.
3. **Day vs. Boarding & PTA Fee Splits:** Fee structures filter cleanly by `class_id` and `boarding_status`, allowing automated termly billing per student classification.
4. **Multi-Currency Readiness:** International schools can issue invoices in `USD`, `GBP`, `EUR`, `XOF`, or `NGN` stored alongside ISO-4217 codes.

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `finance.fee_structure_updated`, `finance.invoices_batch_generated`, `payment.initialized`, `payment.succeeded`, `payment.webhook_rejected`, `finance.receipt_issued`, `finance.invoice_voided`, `finance.expense_approved`.
- **Notifications:** Sends signed receipt summary via `in_app` and configured Email/SMS/WhatsApp when payment succeeds; sends scheduled fee reminder notices to `is_fee_payer` guardians.

---

## 9. Edge Cases & Failure Modes

1. **Duplicate Webhook Delivery:** Replayed Paystack/MoMo webhooks with the same `payment_transactions.reference` acknowledge `200 OK` idempotently without double-crediting `invoices.amount_paid` or issuing duplicate receipts.
2. **Forged Webhook Signature:** Missing or invalid HMAC signature returns `401 ERR_UNAUTHORIZED` and writes a `critical` `payment.webhook_rejected` event to `audit_logs`.
3. **Unconfigured Payment Gateway:** Initializing Paystack or MoMo when `is_enabled = false` or credentials are absent throws `ProviderNotConfiguredError` (`503 ERR_PROVIDER_NOT_CONFIGURED`) without fabricating a reference.
4. **Overpayment Guard:** Payments exceeding `invoice.balance_due` are rejected (`422 ERR_VALIDATION_FAILED`) unless the school explicitly enables student credit-balance carry-forward.
5. **Voiding Issued Invoices/Receipts:** Issued invoices and receipts are never hard-deleted; voiding requires a mandatory reason (`>= 3 chars`), updates status to `voided`, and posts a reversing `journal_entries` transaction.
6. **Unbalanced Journal Entry:** Any database transaction attempting `SUM(debit) != SUM(credit)` is aborted at commit by PostgreSQL's deferred constraint trigger.

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** Pesewa conversion, discount/scholarship math, double-entry balance validator, and unconfigured provider rejection.
- **DB/RLS Tests:** Verify Teacher cannot query `invoices` or `expenses`; Parent A cannot view Parent B's student invoices or receipts; unbalanced `journal_lines` fails DB commit.
- **Integration & E2E Tests:** Generate term invoices -> record manual payment & verify receipt -> test idempotent webhook replay -> verify `balance_due` updates to `0.00` and double-entry ledger balances.
