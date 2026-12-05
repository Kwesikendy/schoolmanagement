-- 0012_communication_and_operations.sql
-- Phase 6: Timetable, Announcements, In-App Notifications, Library,
-- Transport, Inventory, Leave Requests, and Configurable Payroll with strict RLS.

BEGIN;

-- 1. Timetable Entries
CREATE TABLE IF NOT EXISTS public.timetable_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id uuid NULL REFERENCES public.subjects(id) ON DELETE SET NULL,
  teacher_staff_id uuid NULL REFERENCES public.staff(id) ON DELETE SET NULL,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time time NOT NULL,
  end_time time NOT NULL CHECK (end_time > start_time),
  room_name varchar(64) NULL,
  is_break boolean NOT NULL DEFAULT false,
  break_label varchar(64) NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_timetable_school_class_day
  ON public.timetable_entries (school_id, class_id, day_of_week)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_timetable_entries_updated_at
  BEFORE UPDATE ON public.timetable_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Announcements
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  class_id uuid NULL REFERENCES public.classes(id) ON DELETE SET NULL,
  title varchar(180) NOT NULL,
  body text NOT NULL,
  audience varchar(24) NOT NULL DEFAULT 'all'
    CHECK (audience IN ('all', 'staff', 'parents', 'students')),
  status varchar(16) NOT NULL DEFAULT 'published'
    CHECK (status IN ('draft', 'published', 'archived')),
  published_at timestamptz NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_announcements_school_pub
  ON public.announcements (school_id, published_at DESC)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_announcements_updated_at
  BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. In-App Notifications
CREATE TABLE IF NOT EXISTS public.in_app_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  recipient_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title varchar(180) NOT NULL,
  body text NOT NULL,
  category varchar(40) NOT NULL DEFAULT 'general',
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_in_app_notifications_recipient
  ON public.in_app_notifications (school_id, recipient_profile_id, is_read);

-- 4. Library Books
CREATE TABLE IF NOT EXISTS public.library_books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  isbn varchar(32) NULL,
  title varchar(200) NOT NULL,
  author varchar(140) NOT NULL,
  publisher varchar(140) NULL,
  category varchar(80) NOT NULL DEFAULT 'General',
  total_copies integer NOT NULL DEFAULT 1 CHECK (total_copies >= 0),
  available_copies integer NOT NULL DEFAULT 1 CHECK (available_copies >= 0 AND available_copies <= total_copies),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_library_books_school
  ON public.library_books (school_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_library_books_updated_at
  BEFORE UPDATE ON public.library_books
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Library Book Loans
CREATE TABLE IF NOT EXISTS public.book_loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  book_id uuid NOT NULL REFERENCES public.library_books(id) ON DELETE RESTRICT,
  student_id uuid NULL REFERENCES public.students(id) ON DELETE SET NULL,
  staff_id uuid NULL REFERENCES public.staff(id) ON DELETE SET NULL,
  borrower_name varchar(160) NOT NULL,
  borrowed_at timestamptz NOT NULL DEFAULT now(),
  due_date date NOT NULL,
  returned_at timestamptz NULL,
  fine_amount numeric(14, 2) NOT NULL DEFAULT 0.00 CHECK (fine_amount >= 0),
  status varchar(16) NOT NULL DEFAULT 'borrowed'
    CHECK (status IN ('borrowed', 'returned', 'overdue')),
  issued_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_book_loans_school_status
  ON public.book_loans (school_id, status);

CREATE TRIGGER trg_book_loans_updated_at
  BEFORE UPDATE ON public.book_loans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Transport Vehicles
CREATE TABLE IF NOT EXISTS public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  registration_number varchar(32) NOT NULL,
  model varchar(100) NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  driver_name varchar(140) NOT NULL,
  driver_phone varchar(24) NULL,
  status varchar(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'maintenance', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vehicles_school_reg
  ON public.vehicles (school_id, registration_number)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_vehicles_updated_at
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Transport Routes
CREATE TABLE IF NOT EXISTS public.transport_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  vehicle_id uuid NULL REFERENCES public.vehicles(id) ON DELETE SET NULL,
  route_name varchar(140) NOT NULL,
  stops_summary text NOT NULL DEFAULT '',
  term_fee numeric(14, 2) NOT NULL DEFAULT 0.00 CHECK (term_fee >= 0),
  currency char(3) NOT NULL DEFAULT 'GHS',
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE TRIGGER trg_transport_routes_updated_at
  BEFORE UPDATE ON public.transport_routes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Student Transport Assignments
CREATE TABLE IF NOT EXISTS public.student_transport_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  route_id uuid NOT NULL REFERENCES public.transport_routes(id) ON DELETE RESTRICT,
  stop_name varchar(120) NULL,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_transport_active
  ON public.student_transport_assignments (school_id, student_id)
  WHERE status = 'active' AND deleted_at IS NULL;

CREATE TRIGGER trg_student_transport_updated_at
  BEFORE UPDATE ON public.student_transport_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Inventory & Assets
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  sku varchar(40) NOT NULL,
  name varchar(160) NOT NULL,
  category varchar(80) NOT NULL DEFAULT 'Supplies',
  quantity_on_hand integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  reorder_level integer NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  unit_cost numeric(14, 2) NOT NULL DEFAULT 0.00 CHECK (unit_cost >= 0),
  location varchar(120) NULL,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_items_school_sku
  ON public.inventory_items (school_id, sku)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_inventory_items_updated_at
  BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. Inventory Stock Movements
CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  tx_type varchar(20) NOT NULL
    CHECK (tx_type IN ('purchase', 'issue', 'return', 'adjustment')),
  quantity integer NOT NULL CHECK (quantity > 0),
  notes text NULL,
  recorded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_item
  ON public.inventory_transactions (school_id, item_id, created_at DESC);

-- 11. HR Leave Requests
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  leave_type varchar(40) NOT NULL DEFAULT 'annual',
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date >= start_date),
  reason text NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_school_status
  ON public.leave_requests (school_id, status);

CREATE TRIGGER trg_leave_requests_updated_at
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 12. Configurable Payroll Records (strictly restricted to payroll.view / payroll.run)
CREATE TABLE IF NOT EXISTS public.payroll_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  period_label varchar(40) NOT NULL,
  basic_salary numeric(14, 2) NOT NULL CHECK (basic_salary >= 0),
  allowances numeric(14, 2) NOT NULL DEFAULT 0.00 CHECK (allowances >= 0),
  deductions numeric(14, 2) NOT NULL DEFAULT 0.00 CHECK (deductions >= 0),
  net_pay numeric(14, 2) NOT NULL CHECK (net_pay >= 0),
  currency char(3) NOT NULL DEFAULT 'GHS',
  status varchar(16) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'approved', 'paid')),
  approved_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_staff_period
  ON public.payroll_records (school_id, staff_id, period_label);

CREATE TRIGGER trg_payroll_records_updated_at
  BEFORE UPDATE ON public.payroll_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS on all 12 Phase 6 tables
ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_transport_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_records ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.timetable_entries,
  public.announcements,
  public.in_app_notifications,
  public.library_books,
  public.book_loans,
  public.vehicles,
  public.transport_routes,
  public.student_transport_assignments,
  public.inventory_items,
  public.inventory_transactions,
  public.leave_requests,
  public.payroll_records
TO authenticated;

-- RLS Policies
CREATE POLICY timetable_select_tenant ON public.timetable_entries
  FOR SELECT TO authenticated USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY timetable_manage_tenant ON public.timetable_entries
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'academics.timetables.manage') OR public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.timetables.manage') OR public.app_has_permission(school_id, 'academics.setup.manage'));

CREATE POLICY announcements_select_tenant ON public.announcements
  FOR SELECT TO authenticated USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY announcements_manage_tenant ON public.announcements
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'communications.send'))
  WITH CHECK (public.app_has_permission(school_id, 'communications.send'));

CREATE POLICY notifications_select_self ON public.in_app_notifications
  FOR SELECT TO authenticated
  USING (public.app_is_school_member(school_id) AND recipient_profile_id = auth.uid());
CREATE POLICY notifications_update_self ON public.in_app_notifications
  FOR UPDATE TO authenticated
  USING (public.app_is_school_member(school_id) AND recipient_profile_id = auth.uid())
  WITH CHECK (recipient_profile_id = auth.uid());
CREATE POLICY notifications_insert_sender ON public.in_app_notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'communications.send'));

CREATE POLICY library_books_select_tenant ON public.library_books
  FOR SELECT TO authenticated USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY library_books_manage_tenant ON public.library_books
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'library.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'library.manage'));

CREATE POLICY book_loans_select_tenant ON public.book_loans
  FOR SELECT TO authenticated USING (public.app_is_school_member(school_id));
CREATE POLICY book_loans_manage_tenant ON public.book_loans
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'library.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'library.manage'));

CREATE POLICY vehicles_select_tenant ON public.vehicles
  FOR SELECT TO authenticated USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY vehicles_manage_tenant ON public.vehicles
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'transport.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'transport.manage'));

CREATE POLICY transport_routes_select_tenant ON public.transport_routes
  FOR SELECT TO authenticated USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY transport_routes_manage_tenant ON public.transport_routes
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'transport.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'transport.manage'));

CREATE POLICY transport_assign_select_tenant ON public.student_transport_assignments
  FOR SELECT TO authenticated USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY transport_assign_manage_tenant ON public.student_transport_assignments
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'transport.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'transport.manage'));

CREATE POLICY inventory_items_select_tenant ON public.inventory_items
  FOR SELECT TO authenticated USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY inventory_items_manage_tenant ON public.inventory_items
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'inventory.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'inventory.manage'));

CREATE POLICY inventory_tx_select_tenant ON public.inventory_transactions
  FOR SELECT TO authenticated USING (public.app_is_school_member(school_id));
CREATE POLICY inventory_tx_manage_tenant ON public.inventory_transactions
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'inventory.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'inventory.manage'));

CREATE POLICY leave_requests_select_tenant ON public.leave_requests
  FOR SELECT TO authenticated
  USING (public.app_has_permission(school_id, 'staff.view') OR public.app_has_permission(school_id, 'hr.leave.approve'));
CREATE POLICY leave_requests_manage_tenant ON public.leave_requests
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'staff.manage') OR public.app_has_permission(school_id, 'hr.leave.approve'))
  WITH CHECK (public.app_has_permission(school_id, 'staff.manage') OR public.app_has_permission(school_id, 'hr.leave.approve'));

-- Payroll: strictly restricted to payroll.view / payroll.run
CREATE POLICY payroll_select_restricted ON public.payroll_records
  FOR SELECT TO authenticated
  USING (public.app_has_permission(school_id, 'payroll.view') OR public.app_has_permission(school_id, 'payroll.run'));
CREATE POLICY payroll_manage_restricted ON public.payroll_records
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'payroll.run'))
  WITH CHECK (public.app_has_permission(school_id, 'payroll.run'));

COMMIT;
