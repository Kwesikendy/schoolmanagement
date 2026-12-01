# Phase 7 Specification: Campus Operations (Library, Hostel, Transport & Inventory)

## 1. Overview, Dependencies & Business Objectives

- **Dependencies:** Phase 1 (`campuses`, `staff`, `students`), Phase 2 (`guardian_students`), Phase 5 (`NotificationProvider`).
- **Business Objectives:** Digitize non-academic campus operations essential to Ghanaian day and boarding schools: library circulation, boarding house bed allocation & SHS exeat tracking with guardian alerts, school bus routes & pickup PIN verification, and stock/inventory ledger control.

---

## 2. Database Schema Additions & Alterations

All 14 new tables enforce `school_id`, UTC timestamps, `NUMERIC(14,2)` where monetary, and soft-delete (`deleted_at`, `deleted_by`):

- **Library (2 tables):**
  1. `library_books` (`id`, `school_id`, `campus_id NULL`, `isbn varchar(20)`, `title text`, `author text`, `category varchar(60)`, `copies_total integer CHECK (copies_total >= 0)`, `copies_available integer CHECK (copies_available >= 0 AND copies_available <= copies_total)`).
  2. `library_loans` (`id`, `school_id`, `book_id FK`, `borrower_type` CHECK `('student','staff')`, `borrower_id uuid NOT NULL`, `issued_at timestamptz`, `due_at timestamptz`, `returned_at timestamptz`, `fine_amount NUMERIC(14,2) DEFAULT 0 CHECK (fine_amount >= 0)`).
- **Hostel / Boarding (5 tables):**
  3. `hostels` (`id`, `school_id`, `campus_id FK NULL`, `name varchar(120)`, `gender_policy` CHECK `('male','female','mixed')`, `capacity integer CHECK (capacity > 0)`, `warden_staff_id uuid REFERENCES staff(id)`).
  4. `hostel_rooms` (`id`, `school_id`, `hostel_id FK ON DELETE CASCADE`, `room_number varchar(24)`, `capacity integer CHECK (capacity > 0)`).
  5. `hostel_beds` (`id`, `school_id`, `room_id FK ON DELETE CASCADE`, `bed_code varchar(24)`, `status` CHECK `('available','occupied','maintenance')`).
  6. `bed_allocations` (`id`, `school_id`, `student_id FK`, `bed_id FK`, `academic_year_id FK`, `allocated_at timestamptz`, `released_at timestamptz`). Partial unique `(school_id, bed_id) WHERE released_at IS NULL AND deleted_at IS NULL`; partial unique `(school_id, student_id, academic_year_id) WHERE released_at IS NULL AND deleted_at IS NULL`.
  7. `exeat_requests` (`id`, `school_id`, `student_id FK`, `reason text NOT NULL`, `depart_at timestamptz NOT NULL`, `expected_return_at timestamptz NOT NULL`, `returned_at timestamptz`, `guardian_notified_at timestamptz`, `status` CHECK `('pending','approved','checked_out','returned','overdue','rejected')`, `approved_by uuid REFERENCES profiles(id)`).
- **Transport (5 tables):**
  8. `vehicles` (`id`, `school_id`, `registration_no varchar(24)`, `capacity integer CHECK (capacity > 0)`, `driver_staff_id FK NULL`, `attendant_staff_id FK NULL`, `roadworthy_expiry date`).
  9. `transport_routes` (`id`, `school_id`, `campus_id FK NULL`, `vehicle_id FK NULL`, `name varchar(120)`, `term_fee NUMERIC(14,2) DEFAULT 0 CHECK (term_fee >= 0)`).
  10. `route_stops` (`id`, `school_id`, `route_id FK ON DELETE CASCADE`, `name varchar(120)`, `sequence_no smallint`, `pickup_time time`).
  11. `transport_subscriptions` (`id`, `school_id`, `student_id FK`, `route_id FK`, `stop_id FK`, `academic_term_id FK`, `pickup_pin_hash char(64)`).
  12. `transport_trip_logs` (`id`, `school_id`, `route_id FK`, `student_id FK`, `event_type` CHECK `('boarded','alighted')`, `recorded_at timestamptz NOT NULL`, `recorded_by uuid REFERENCES profiles(id)`, `client_event_id uuid`). Partial unique `(school_id, client_event_id) WHERE client_event_id IS NOT NULL`.
- **Inventory (2 tables):**
  13. `inventory_items` (`id`, `school_id`, `campus_id FK NULL`, `sku varchar(40)`, `name varchar(160)`, `category varchar(60)`, `unit varchar(24)`, `quantity_on_hand integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0)`, `reorder_level integer NOT NULL DEFAULT 0`). Partial unique `(school_id, sku) WHERE deleted_at IS NULL`.
  14. `stock_movements` (`id`, `school_id`, `item_id FK`, `movement_type` CHECK `('in','out','adjustment')`, `quantity integer NOT NULL CHECK (quantity > 0)`, `reference text`, `performed_by uuid REFERENCES profiles(id)`).

---

## 3. RLS Policies & Storage Bucket Usage

- **Role-Scoped Operational Access:**
  - `librarian` manages `library_books` and `library_loans` (cannot read finance, payroll, or grades).
  - `hostel_warden` manages `hostels`, `hostel_rooms`, `hostel_beds`, `bed_allocations`, and `exeat_requests`.
  - `transport_officer` manages `vehicles`, `transport_routes`, `route_stops`, `transport_subscriptions`, and `transport_trip_logs`.
  - `parent_guardian` and `student` can `SELECT` their own/ward's active `library_loans`, `bed_allocations`, `exeat_requests`, and `transport_trip_logs`.
- **Storage:** Vehicle roadworthy certificates and signed exeat letters use `exports-reports` / `student-documents` private buckets.

---

## 4. RBAC Permissions & Role Assignments

- `library.manage`: `school_owner`, `school_admin`, `librarian`.
- `hostel.manage`: `school_owner`, `school_admin`, `hostel_warden`.
- `transport.manage`: `school_owner`, `school_admin`, `transport_officer`.
- `inventory.manage`: `school_owner`, `school_admin`.
- Read projections for families use `portal.parent.access` and `portal.student.access`.

---

## 5. API Endpoints (`/api/v1/*`) & Flutter Sync Considerations

- `GET/POST /api/v1/library/books` & `/api/v1/library/loans` (`POST /:id/return`)
- `GET/POST /api/v1/hostel/houses`, `/api/v1/hostel/allocations`, `/api/v1/hostel/exeats` (`POST /:id/checkout`, `POST /:id/return`)
- `GET/POST /api/v1/transport/routes`, `POST /api/v1/transport/trips` (idempotent offline trip log ingestion for mobile bus attendants using `client_event_id`)
- `GET/POST /api/v1/inventory/items` & `/api/v1/inventory/movements`.

---

## 6. Web App UI Routes & Component Architecture

- `/operations/library`: ISBN/title catalog & one-click issue/return desk.
- `/operations/hostels`: House/room/bed occupancy grid with gender-policy validation.
- `/operations/exeats`: Boarding exeat approval queue with overdue status badges and guardian alert indicators.
- `/operations/transport`: Route/stop manager, vehicle roadworthy expiry tracker, and live boarding/alighting feed.
- `/operations/inventory`: Stock-on-hand ledger with low-stock (`<= reorder_level`) warnings.

---

## 7. Ghana & International Domain Business Logic

1. **SHS Boarding Exeat Workflow:** Boarding houses enforce `gender_policy` matching student gender, require housemaster/warden approval, and trigger guardian notifications on checkout and overdue return.
2. **School Bus Guardian Pickup PIN:** Stores `pickup_pin_hash` (`SHA-256`) on `transport_subscriptions`; wrong PIN attempts are rejected and audited.
3. **Optional Library Fine Invoicing:** Overdue library fines (`NUMERIC(14,2)`) can post to Phase 4 student invoices when `finance` is active.

---

## 8. Audit Events & Notification Triggers

- **Audit Events:** `library.loan_issued`, `hostel.bed_allocated`, `hostel.exeat_approved`, `hostel.exeat_checked_out`, `transport.invalid_pickup_pin`, `inventory.stock_adjusted`.
- **Notifications:** Sends `in_app` + configured SMS/WhatsApp/Push to guardian on `exeat_requests` checkout/overdue and `transport_trip_logs` boarding/alighting events.

---

## 9. Edge Cases & Failure Modes

1. **Bed Over-Allocation:** Assigning a student to an already occupied bed or allocating a second active bed in the same academic year fails (`409 ERR_CONFLICT`).
2. **Zero-Copy Book Loan:** Issuing a `library_books` record when `copies_available = 0` is blocked (`409 ERR_CONFLICT`).
3. **Negative Stock Guard:** Recording a stock-out exceeding `quantity_on_hand` fails the PostgreSQL `CHECK (quantity_on_hand >= 0)` constraint (`422 ERR_VALIDATION_FAILED`).
4. **Wrong Bus Pickup PIN:** Entering an incorrect pickup PIN rejects handoff (`403 ERR_FORBIDDEN`) and logs a `warning` audit event (`transport.invalid_pickup_pin`).
5. **Offline Bus Trip Sync Replay:** Mobile attendant syncing the same boarding event twice with `client_event_id` deduplicates cleanly without duplicate notifications.
6. **Hostel Gender Mismatch:** Allocating a student whose `gender` conflicts with `hostels.gender_policy` (`male`/`female`) is rejected (`422 ERR_VALIDATION_FAILED`).

---

## 10. Acceptance Criteria & Verification Plan

- **Unit Tests:** Book copy availability transitions, stock movement atomic math, pickup PIN hash verification, exeat overdue detector.
- **DB/RLS Tests:** Verify `librarian` cannot access `hostel_beds` or `invoices`; `hostel_warden` cannot read `student_scores`; `CHECK (quantity_on_hand >= 0)` enforces non-negativity.
- **Integration & E2E Tests:** Allocate boarding bed -> submit & approve exeat -> check out student -> verify guardian notification & `audit_logs` trail; test offline transport trip replay idempotency.
