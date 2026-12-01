-- 0011_financial_management.sql
-- Phase 5: Fee Categories, Fee Structures, Invoices, Immutable Payments Ledger
-- (with idempotency keys and immutability trigger), Financial Adjustments,
-- and Derived Balance View with strict multi-tenant RLS.

BEGIN;

-- 1. Fee Categories
CREATE TABLE IF NOT EXISTS public.fee_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  code varchar(32) NOT NULL,
  name varchar(120) NOT NULL,
  description text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fee_categories_school_code
  ON public.fee_categories (school_id, code)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_fee_categories_updated_at
  BEFORE UPDATE ON public.fee_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Fee Structures (class/term fee templates)
CREATE TABLE IF NOT EXISTS public.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  academic_term_id uuid NULL REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  class_id uuid NULL REFERENCES public.classes(id) ON DELETE SET NULL,
  fee_category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE RESTRICT,
  name varchar(160) NOT NULL,
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'GHS'
    CHECK (currency IN ('GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN')),
  is_optional boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_fee_structures_school
  ON public.fee_structures (school_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_fee_structures_updated_at
  BEFORE UPDATE ON public.fee_structures
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Invoices
CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  academic_term_id uuid NULL REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  invoice_number varchar(48) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'GHS'
    CHECK (currency IN ('GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN')),
  subtotal_amount numeric(14, 2) NOT NULL CHECK (subtotal_amount >= 0),
  discount_amount numeric(14, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  total_amount numeric(14, 2) NOT NULL CHECK (total_amount >= 0),
  due_date date NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'partially_paid', 'paid', 'void')),
  issued_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_school_number
  ON public.invoices (school_id, invoice_number)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_invoices_school_student
  ON public.invoices (school_id, student_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Invoice Line Items
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  fee_category_id uuid NULL REFERENCES public.fee_categories(id) ON DELETE SET NULL,
  description varchar(200) NOT NULL,
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice
  ON public.invoice_items (invoice_id);

-- 5. Payments (IMMUTABLE financial ledger with idempotency key)
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  receipt_number varchar(48) NOT NULL,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'GHS'
    CHECK (currency IN ('GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN')),
  payment_method varchar(24) NOT NULL
    CHECK (payment_method IN ('cash', 'bank_transfer', 'mtn_momo', 'telecel_cash', 'at_money', 'paystack', 'cheque')),
  provider_reference varchar(120) NULL,
  idempotency_key varchar(128) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed', 'reversed')),
  recorded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  paid_at timestamptz NOT NULL DEFAULT now(),
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_school_receipt
  ON public.payments (school_id, receipt_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_school_idempotency
  ON public.payments (school_id, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_payments_school_invoice
  ON public.payments (school_id, invoice_id);

-- Immutability guard: completed payments can NEVER be deleted or have core financial fields altered
CREATE OR REPLACE FUNCTION public.enforce_payment_immutability()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Completed payments are immutable and cannot be deleted; record a refund or reversal adjustment instead';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.amount <> OLD.amount
       OR NEW.currency <> OLD.currency
       OR NEW.invoice_id <> OLD.invoice_id
       OR NEW.student_id <> OLD.student_id
       OR NEW.receipt_number <> OLD.receipt_number
       OR NEW.idempotency_key <> OLD.idempotency_key THEN
      RAISE EXCEPTION 'Core financial fields on payments are immutable; use financial_adjustments for corrections';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payments_immutable
  BEFORE UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_payment_immutability();

-- 6. Financial Adjustments (discounts, scholarships, refunds, reversals)
CREATE TABLE IF NOT EXISTS public.financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  payment_id uuid NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  adjustment_type varchar(24) NOT NULL
    CHECK (adjustment_type IN ('discount', 'scholarship', 'refund', 'reversal')),
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'GHS',
  reason text NOT NULL,
  approved_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_financial_adjustments_invoice
  ON public.financial_adjustments (school_id, invoice_id);

-- 7. Derived Balance View (source of truth calculated from verified financial records)
CREATE OR REPLACE VIEW public.v_invoice_balances AS
SELECT
  i.id AS invoice_id,
  i.school_id,
  i.student_id,
  i.invoice_number,
  i.currency,
  i.total_amount,
  COALESCE((
    SELECT SUM(p.amount) FROM public.payments p
     WHERE p.invoice_id = i.id AND p.status = 'completed'
  ), 0.00)::numeric(14, 2) AS gross_paid,
  COALESCE((
    SELECT SUM(fa.amount) FROM public.financial_adjustments fa
     WHERE fa.invoice_id = i.id AND fa.adjustment_type IN ('refund', 'reversal')
  ), 0.00)::numeric(14, 2) AS refunded_amount,
  COALESCE((
    SELECT SUM(fa.amount) FROM public.financial_adjustments fa
     WHERE fa.invoice_id = i.id AND fa.adjustment_type IN ('discount', 'scholarship')
  ), 0.00)::numeric(14, 2) AS extra_credits,
  GREATEST(
    0.00,
    i.total_amount
    - COALESCE((SELECT SUM(fa.amount) FROM public.financial_adjustments fa WHERE fa.invoice_id = i.id AND fa.adjustment_type IN ('discount', 'scholarship')), 0.00)
    - COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.invoice_id = i.id AND p.status = 'completed'), 0.00)
    + COALESCE((SELECT SUM(fa.amount) FROM public.financial_adjustments fa WHERE fa.invoice_id = i.id AND fa.adjustment_type IN ('refund', 'reversal')), 0.00)
  )::numeric(14, 2) AS balance_due
FROM public.invoices i
WHERE i.deleted_at IS NULL;

-- 8. Enable RLS & define strict multi-tenant policies on all 6 financial tables
ALTER TABLE public.fee_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_adjustments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.fee_categories,
  public.fee_structures,
  public.invoices,
  public.invoice_items,
  public.payments,
  public.financial_adjustments
TO authenticated;

GRANT SELECT ON public.v_invoice_balances TO authenticated;

CREATE POLICY fee_categories_select_tenant ON public.fee_categories
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'finance.view'));
CREATE POLICY fee_categories_manage_tenant ON public.fee_categories
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'finance.setup'))
  WITH CHECK (public.app_has_permission(school_id, 'finance.setup'));

CREATE POLICY fee_structures_select_tenant ON public.fee_structures
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'finance.view'));
CREATE POLICY fee_structures_manage_tenant ON public.fee_structures
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'finance.setup'))
  WITH CHECK (public.app_has_permission(school_id, 'finance.setup'));

CREATE POLICY invoices_select_tenant ON public.invoices
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'finance.view'));
CREATE POLICY invoices_manage_tenant ON public.invoices
  FOR ALL TO authenticated
  USING (
    public.app_has_permission(school_id, 'finance.setup')
    OR public.app_has_permission(school_id, 'finance.collect')
  )
  WITH CHECK (
    public.app_has_permission(school_id, 'finance.setup')
    OR public.app_has_permission(school_id, 'finance.collect')
  );

CREATE POLICY invoice_items_select_tenant ON public.invoice_items
  FOR SELECT TO authenticated
  USING (public.app_has_permission(school_id, 'finance.view'));
CREATE POLICY invoice_items_manage_tenant ON public.invoice_items
  FOR ALL TO authenticated
  USING (
    public.app_has_permission(school_id, 'finance.setup')
    OR public.app_has_permission(school_id, 'finance.collect')
  )
  WITH CHECK (
    public.app_has_permission(school_id, 'finance.setup')
    OR public.app_has_permission(school_id, 'finance.collect')
  );

CREATE POLICY payments_select_tenant ON public.payments
  FOR SELECT TO authenticated
  USING (public.app_has_permission(school_id, 'finance.view'));
CREATE POLICY payments_insert_tenant ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'finance.collect'));

CREATE POLICY financial_adjustments_select_tenant ON public.financial_adjustments
  FOR SELECT TO authenticated
  USING (public.app_has_permission(school_id, 'finance.view'));
CREATE POLICY financial_adjustments_insert_tenant ON public.financial_adjustments
  FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'finance.reconcile'));

COMMIT;
