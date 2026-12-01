# Phase 6 Specification: HR, Payroll (SSNIT/PAYE) & Staff Management

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phase 1 (`staff`, `staff-documents` private bucket), Phase 4 (`ledger_accounts`, `journal_entries`, `payment_transactions`).
- **Business Objectives:** Manage staff employment contracts, leave balances and approvals, NTC teacher licensing/CPD renewals, Ghana SSNIT Tier 1/2/3 + parameterized GRA PAYE payroll runs, encrypted/private payslip PDFs, and automated general ledger posting.

---

## 2. Database Schema Additions & Alterations

All 8 new tables carry `school_id` (nullable only on global `statutory_tax_configs` presets), UTC timestamps, `NUMERIC(14,2)` financial fields, and soft-delete columns (`deleted_at`, `deleted_by`) on mutable operational tables:

1. **`staff_contracts`:** `id`, `school_id`, `staff_id FK`, `contract_type varchar(24)`, `basic_salary NUMERIC(14,2) CHECK (basic_salary >= 0)`, `currency CHAR(3) DEFAULT 'GHS'`, `allowances jsonb DEFAULT '[]'`, `bank_name varchar(120)`, `bank_branch varchar(100)`, `bank_account_masked varchar(32)`, `momo_number_e164 varchar(20)`, `starts_on date NOT NULL`, `ends_on date`, `document_asset_id uuid NULL REFERENCES file_assets(id)`.
2. **`leave_types`:** `id`, `school_id`, `name varchar(80)`, `days_per_year integer CHECK (days_per_year >= 0)`, `is_paid boolean DEFAULT true`. Partial unique `(school_id, name) WHERE deleted_at IS NULL`.
3. **`leave_requests`:** `id`, `school_id`, `staff_id FK`, `leave_type_id FK`, `start_date date NOT NULL`, `end_date date NOT NULL CHECK (end_date >= start_date)`, `days_requested numeric(4,1) CHECK (days_requested > 0)`, `reason text`, `status varchar(20) DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled'))`, `reviewed_by uuid REFERENCES profiles(id)`, `reviewed_at timestamptz`.
4. **`statutory_tax_configs`:** `id`, `school_id uuid NULL REFERENCES schools(id)`, `country_code CHAR(2) DEFAULT 'GH'`, `effective_from date NOT NULL`, `ssnit_tier1_employer_pct NUMERIC(5,2)`, `ssnit_tier1_employee_pct NUMERIC(5,2)`, `ssnit_tier2_pct NUMERIC(5,2)`, `paye_brackets jsonb NOT NULL`, `is_active boolean DEFAULT true`. *(Parameterized brackets ensure GRA tax schedule updates require zero code deploys.)*
5. **`payroll_runs`:** `id`, `school_id`, `pay_period_month smallint CHECK (pay_period_month BETWEEN 1 AND 12)`, `pay_period_year smallint CHECK (pay_period_year >= 2020)`, `currency CHAR(3) DEFAULT 'GHS'`, `total_gross NUMERIC(14,2) NOT NULL DEFAULT 0`, `total_deductions NUMERIC(14,2) NOT NULL DEFAULT 0`, `total_net NUMERIC(14,2) NOT NULL DEFAULT 0`, `status varchar(20) DEFAULT 'draft' CHECK (status IN ('draft','computed','approved','paid','voided'))`, `approved_by uuid REFERENCES profiles(id)`, `paid_at timestamptz`. Partial unique `(school_id, pay_period_year, pay_period_month) WHERE deleted_at IS NULL AND status <> 'voided'`.
6. **`payslips`:** `id`, `school_id`, `payroll_run_id FK ON DELETE CASCADE`, `staff_id FK`, `gross_pay NUMERIC(14,2)`, `ssnit_employee NUMERIC(14,2)`, `ssnit_employer NUMERIC(14,2)`, `tier3_provident NUMERIC(14,2) DEFAULT 0`, `taxable_income NUMERIC(14,2)`, `paye_tax NUMERIC(14,2)`, `other_deductions NUMERIC(14,2) DEFAULT 0`, `net_pay NUMERIC(14,2)`, `pdf_asset_id uuid NULL REFERENCES file_assets(id)`. Unique `(school_id, payroll_run_id, staff_id)`.
7. **`staff_appraisals`:** `id`, `school_id`, `staff_id FK`, `academic_year_id FK`, `reviewer_staff_id FK`, `rating numeric(3,2)`, `summary text`, `status`.
8. **`ntc_cpd_logs`:** `id`, `school_id`, `staff_id FK`, `ntc_license_number varchar(40)`, `activity_title varchar(160)`, `cpd_points numeric(5,2) CHECK (cpd_points >= 0)`, `completed_on date`, `renewal_due_date date`.

---

## 3. RLS Policies & Storage Bucket Usage

- **Strict Salary Isolation:** `staff` members can `SELECT` **ONLY** their own `staff_contracts`, `leave_requests`, `payslips`, and `staff_appraisals` (via `staff.profile_id = auth.uid()`). Teachers and registrars cannot query peer salaries, bank accounts, or SSNIT/TIN deductions.
- **Payroll Officers:** `bursar_accountant` and `school_owner` manage `payroll_runs`, `payslips`, and `staff_contracts`; `school_admin` and `principal_head` approve `leave_requests` and view appraisals.
- **Private Storage (`staff-documents`):** Signed contracts, NTC certificates, and generated payslip PDFs live in `{school_id}/staff/{staff_id}/{asset_uuid}_{filename}` with 60s-300s signed URLs.

---

## 4. RBAC Permissions & Role Assignments

- `staff.view` & `staff.manage`: `school_owner`, `school_admin`, `principal_head` (`staff.view` also `bursar_accountant`).
- `hr.leave.approve`: `school_owner`, `school_admin`, `principal_head`.
- `payroll.view` & `payroll.run`: `school_owner`, `bursar_accountant`.
- *(Note: Phase 6 may optionally separate `payroll.approve` for dual-control owner sign-off.)*

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

- `GET/POST /api/v1/hr/contracts`, `/api/v1/hr/leave-types`, `/api/v1/hr/leave-requests` (staff submit own; approvers decide), `POST /api/v1/hr/leave-requests/:id/decision`
- `GET/POST /api/v1/payroll/statutory-configs`
- `GET/POST /api/v1/payroll/runs`, `POST /api/v1/payroll/runs/:id/compute` (`Idempotency-Key`), `POST /api/v1/payroll/runs/:id/approve`
- `GET /api/v1/payroll/payslips` (self-service for staff; all for Bursar/Owner)
- `GET /api/v1/payroll/statutory-exports?run_id=...&type=ssnit|paye` (writes CSV to `exports-reports` and returns signed URL).

---

## 6. Web App UI Routes & Component Architecture

- `/hr/staff`: Staff directory with NTC renewal countdown badges & contract coverage indicators.
- `/hr/leave`: Leave request submission drawer & Principal/Admin approval queue.
- `/hr/appraisals`: Annual appraisal review workbench.
- `/payroll`: Monthly payroll run wizard (`Draft -> Computed -> Approved -> Paid`).
- `/payroll/runs/[id]`: Detailed payslip ledger table (`tabular-nums`, Gross, SSNIT, Taxable, PAYE, Net).
- `/payroll/my-payslips`: Employee self-service payslip archive with signed PDF download.
- `/payroll/statutory`: SSNIT Tier 1/2/3 & GRA PAYE schedule export center.

---

## 7. Ghana & International Domain Business Logic

1. **SSNIT Contributions:** Computes Tier 1 (`13.0%` employer / `5.5%` employee standard split, configurable via `statutory_tax_configs`) + Tier 2 (`5.0%` mandatory occupational pension) + optional Tier 3 provident fund relief before computing taxable income.
2. **GRA Graduated PAYE Tax Brackets:** Applies marginal tax bands (`0%`, `5%`, `10%`, `17.5%`, `25%`, `30%`, `35%`) from `statutory_tax_configs.paye_brackets` JSONB ordered by band ceiling.
3. **National Teaching Council (NTC) Compliance:** Tracks `ntc_license_number`, annual CPD points earned, and `renewal_due_date` alerts for Ghanaian teaching staff.
4. **International Country Tax Engine:** `statutory_tax_configs.country_code` supports non-Ghana tenants with localized social security and income tax brackets.

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `hr.contract_updated`, `hr.leave_decided`, `payroll.run_computed`, `payroll.run_approved`, `payroll.statutory_exported`.
- **Notifications:** `in_app` + Email alerts on leave approval/rejection and when monthly payslips are approved/ready for download.

---

## 9. Edge Cases & Failure Modes

1. **Duplicate Payroll Run:** Creating a second active `payroll_runs` entry for the same `(school_id, pay_period_year, pay_period_month)` fails (`409 ERR_CONFLICT`).
2. **Terminated Staff Exclusion:** Staff with `status = 'terminated'` or `hire_date` after period end are excluded from payroll computation automatically.
3. **Negative Net Pay Guard:** If deductions exceed gross pay (`net_pay < 0`), computation flags the payslip and blocks payroll approval (`422 ERR_VALIDATION_FAILED`).
4. **Overlapping Leave Requests:** Submitting an overlapping date range for the same `staff_id` with an active `pending`/`approved` request returns `409 ERR_CONFLICT`.
5. **Unbalanced Ledger Post on Approval:** Approving payroll posts a balanced summary `journal_entries` record (Salary Expense + Employer SSNIT Debit = Net Salaries Payable + PAYE Payable + SSNIT Payable Credit).
6. **Unauthorized Peer Payslip Read:** A teacher requesting `/api/v1/payroll/payslips` receives only rows matching their `staff.id`; direct lookup of another staff member's payslip returns `403`/`404`.

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** SSNIT Tier 1/2/3 calculator, GRA marginal PAYE bracket calculator across all bands, negative net pay guard, leave day calculator.
- **DB/RLS Tests:** Verify Staff A cannot read Staff B's `payslips` or `staff_contracts`; Teacher cannot access `payroll_runs`.
- **Integration & E2E Tests:** Configure Ghana tax brackets -> create staff contract -> compute & approve payroll run -> verify balanced `journal_entries` in Phase 4 ledger -> download self-service payslip via signed URL.
