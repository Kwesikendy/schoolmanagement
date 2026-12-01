# MasterMade School360: Phases 2-9 Implementation Roadmap

**Foundation Baseline:** Phase 1 (Monorepo, 27-Table Multi-Tenant PostgreSQL + RLS, Auth/RBAC, Web Shell, Provider Abstractions)  
**Target:** Full Commercial School ERP/SaaS + Flutter Mobile & International Expansion  

---

## 1. Roadmap Overview & Dependency DAG

```text
Phase 1: Foundation & Multi-Tenant Core
   │
   ├──► Phase 2: Admissions & Student Information System (SIS)
   │       │
   │       ├──► Phase 3: Academics, Attendance, Timetable & Assessments
   │       │       │
   │       │       ├──► Phase 4: Finance, Fee Structures, Paystack/MoMo & Accounting
   │       │       │       │
   │       │       │       ├──► Phase 5: Communications & Parent/Student Portal
   │       │       │       │
   │       │       │       └──► Phase 6: HR, Payroll (SSNIT/PAYE) & Staff Management
   │       │       │
   │       │       └──► Phase 7: Campus Operations (Library, Hostel, Transport, Inventory)
   │       │
   │       └──────────────► Phase 8: Analytics, EMIS Compliance, Act 843 SAR & Privacy-Gated AI
   │
   └──────────────────────► Phase 9: Flutter Mobile Apps & International Multi-Campus Scaling
                            (Consumes Phases 1-8 /api/v1/* contracts & delta-sync)
```

*Recommended sequential delivery order: `P1 -> P2 -> P3 -> P4 -> P5 -> P6 -> P7 -> P8 -> P9`. Phases 5 (Comms/Portals) and 6 (HR/Payroll) can execute in parallel once Phases 2-4 data structures are live.*

---

## 2. Non-Negotiable Cross-Phase Engineering Standards

Every module added in Phases 2-9 MUST uphold all Phase 1 invariants:

1. **Database & Multi-Tenancy:**
   - Every tenant-owned table includes `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT`, UTC `created_at`/`updated_at` (`set_updated_at()` trigger), `deleted_at`/`deleted_by`, and partial unique indexes `WHERE deleted_at IS NULL`.
   - Every table enables `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with policies using `app_is_school_member`, `app_has_permission`, and `app_is_guardian_of`.
   - Every monetary amount uses `NUMERIC(14, 2)` paired with ISO-4217 `currency CHAR(3)` (never `FLOAT`/`DOUBLE`).
2. **API & Flutter Offline Readiness:**
   - All endpoints live under `/api/v1/*`, return `ApiSuccess<T>` / `ApiError` envelopes, enforce `requireAuth -> requireTenant -> requirePermission`, and reject client `school_id` tampering (`403 ERR_TENANT_ACCESS_DENIED`).
   - Mobile-consumable collections support cursor pagination and `?updated_since=<ISO>&include_deleted=true` delta-sync; sensitive mutations require `Idempotency-Key` and optimistic `expected_updated_at`.
3. **Ghana Act 843 & Security:**
   - Minor data processing respects verified `guardian_consents`; statutory IDs remain masked/hashed; exports go exclusively to private `exports-reports` with short-lived signed URLs; sensitive mutations write immutable `audit_logs`.
4. **UI & Design System:**
   - Follows `Plus Jakarta Sans` + `JetBrains Mono`, matte `#F8FAFC` / `#EEF2F6` surfaces, crisp `#FFFFFF` cards, per-school hex branding, `tabular-nums` for numbers/currency (`GH₵ 1,250.00`), React Hook Form + Zod, zero gratuitous gradients, and zero em dashes in UI copy.

---

## 3. Master Phase Summary Matrix (Phases 2-9)

| Phase | Specification File | Core Tables Added | Primary Permissions Used | Key Ghana & International Deliverables |
|---|---|---|---|---|
| **Phase 2** | [`phase-02-admissions-sis.md`](roadmap/phase-02-admissions-sis.md) | `admission_cycles`, `admission_applications`, `student_enrollments`, `student_transfers`, `guardian_consents` | `admissions.*`, `students.*`, `storage.signed_url.issue` | BECE/CSSPS SHS intake, Act 843 guardian consent matrix, class promotions, transfers, student ID cards |
| **Phase 3** | [`phase-03-academics-attendance-results.md`](roadmap/phase-03-academics-attendance-results.md) | `subjects`, `class_subjects`, `timetables`, `attendance_sessions`, `attendance_records`, `grading_scales`, `grading_scale_bands`, `assessments`, `student_scores`, `term_results` | `academics.*`, `attendance.*`, `results.*` | NaCCA/GES 30/70 SBA+Exam engine, WASSCE A1-F9 & BECE 1-9 / Cambridge / IB grading, Principal approval lock, report card PDFs |
| **Phase 4** | [`phase-04-finance-payments-accounting.md`](roadmap/phase-04-finance-payments-accounting.md) | `fee_categories`, `fee_structures`, `fee_structure_items`, `discounts_scholarships`, `invoices`, `invoice_items`, `receipts`, `ledger_accounts`, `journal_entries`, `journal_lines`, `expenses` | `finance.view`, `finance.setup`, `finance.collect`, `finance.reconcile`, `finance.expenses.manage` | Termly fee billing, Paystack + MTN MoMo + Telecel + AT Money + Bank + Manual flows, balanced double-entry ledger, arrears aging |
| **Phase 5** | [`phase-05-communications-portals.md`](roadmap/phase-05-communications-portals.md) | `notification_templates`, `announcements`, `message_threads`, `thread_participants`, `messages`, `school_events`, `assignments`, `communication_preferences` | `communications.send`, `communications.templates.manage`, `portal.parent.access`, `portal.student.access` | Hubtel/Arkesel SMS, Meta WhatsApp templates, Email, In-App inbox, Parent ward dashboard, Student portal, Act 843 opt-outs |
| **Phase 6** | [`phase-06-hr-payroll.md`](roadmap/phase-06-hr-payroll.md) | `staff_contracts`, `leave_types`, `leave_requests`, `statutory_tax_configs`, `payroll_runs`, `payslips`, `staff_appraisals`, `ntc_cpd_logs` | `staff.view`, `staff.manage`, `hr.leave.approve`, `payroll.view`, `payroll.run` | SSNIT Tier 1/2/3 + parameterized GRA PAYE tax brackets, NTC CPD tracking, payslip PDFs, statutory export CSVs |
| **Phase 7** | [`phase-07-campus-operations.md`](roadmap/phase-07-campus-operations.md) | `library_books`, `library_loans`, `hostels`, `hostel_rooms`, `hostel_beds`, `bed_allocations`, `exeat_requests`, `vehicles`, `transport_routes`, `route_stops`, `transport_subscriptions`, `transport_trip_logs`, `inventory_items`, `stock_movements` | `library.manage`, `hostel.manage`, `transport.manage`, `inventory.manage` | SHS boarding exeat guardian alerts, bus pickup PIN verification, library circulation, non-negative stock ledger |
| **Phase 8** | [`phase-08-analytics-compliance-ai.md`](roadmap/phase-08-analytics-compliance-ai.md) | `analytics_snapshots`, `compliance_exports`, `sar_requests`, `retention_policies`, `retention_execution_logs`, `automation_rules`, `ai_interaction_logs` | `analytics.view`, `reports.export`, `privacy.sar.manage`, `automations.manage` | GES EMIS annual census exports, Act 843 30-day SAR fulfillment, PII anonymization engine, PII-redacted AI insights |
| **Phase 9** | [`phase-09-mobile-international.md`](roadmap/phase-09-mobile-international.md) | `mobile_devices`, `sync_checkpoints`, `exchange_rates`, `campus_consolidation_views` | Role-scoped permissions + `analytics.view`, `school.settings.manage` | Flutter Android/iOS offline-first app (`apps/mobile`), FCM push, multi-currency consolidation (`GHS`/`XOF`/`USD`/`GBP`), FR/AR l10n |

---

## 4. Cumulative Database & RBAC Expansion Tracker

| Milestone | Tables Added | Cumulative Tables | RBAC Permission Coverage |
|---|---|---|---|
| **Phase 1** | 27 | **27** | All 53 canonical permission keys seeded in `0008_seed_system_rbac.sql` |
| **Phase 2** | 5 | **32** | Activates `admissions.*`, extends `students.*` & `storage.signed_url.issue` |
| **Phase 3** | 10 | **42** | Activates `academics.timetables.manage`, `attendance.*`, `results.*` |
| **Phase 4** | 11 | **53** | Activates `finance.view`, `finance.setup`, `finance.collect`, `finance.reconcile`, `finance.expenses.manage` |
| **Phase 5** | 8 | **61** | Activates `communications.*`, `portal.parent.access`, `portal.student.access` |
| **Phase 6** | 8 | **69** | Activates `hr.leave.approve`, `payroll.view`, `payroll.run` |
| **Phase 7** | 14 | **83** | Activates `library.manage`, `hostel.manage`, `transport.manage`, `inventory.manage` |
| **Phase 8** | 7 | **90** | Activates `analytics.view`, `reports.export`, `privacy.sar.manage`, `automations.manage` |
| **Phase 9** | 4 | **94** | Adds optional phase-9 extension keys (`mobile.sync`, `consolidation.view`, `currency.manage`) if separated from existing `analytics.view` / `school.settings.manage` |

---

## 5. Standard Phase Gate / Definition of Done Checklist

Before any phase (Phases 2-9) is marked complete, implementation teams must satisfy all 6 gates:

1. **Migration & RLS Gate:** Versioned `supabase/migrations/*.sql` applies cleanly on both `embedded-postgres` and Supabase; `tests/db/` proves cross-tenant RLS isolation (`T-RLS-01..04`) and row-level role scoping (e.g., parent wards, teacher classes, staff own payslips).
2. **Contract & Validation Gate:** Request/response DTOs added to `@school360/api-contracts`, Zod schemas added to `@school360/validation`, and zero `any` / `@ts-ignore`.
3. **API & Security Gate:** Integration tests verify `401`/`403` enforcement, `assertNoTenantTampering()`, `Idempotency-Key` conflict handling, and immutable `audit_logs` writes.
4. **Domain Calculator Unit Gate:** Pure-function unit tests cover all phase calculations (e.g., NaCCA 30/70 weighting, double-entry journal balance, SSNIT/PAYE tax brackets, stock non-negativity, currency conversions).
5. **UI & Accessibility Gate:** All new `(dashboard)/*` views use live DB queries, RHF + Zod forms, `tabular-nums`, keyboard navigation, and zero hardcoded metrics or broken buttons.
6. **Build & E2E Gate:** `pnpm typecheck`, `pnpm lint`, `pnpm build`, and Playwright E2E happy + negative paths pass cleanly with zero regressions.
