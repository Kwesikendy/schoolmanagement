-- 0005_ops_payments_storage.sql
-- Notifications, provider configs/deliveries, payment transactions, and private storage asset metadata

-- 22. notifications
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  recipient_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel varchar(24) NOT NULL DEFAULT 'in_app'
    CHECK (channel IN ('email', 'sms', 'whatsapp', 'push', 'in_app')),
  title text NOT NULL,
  body text NOT NULL,
  category varchar(48) NULL,
  action_url text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX idx_notifications_recipient_unread
  ON public.notifications (school_id, recipient_profile_id, read_at)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_notifications_school_created
  ON public.notifications (school_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_notifications_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 23. notification_provider_configs
CREATE TABLE public.notification_provider_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  channel varchar(24) NOT NULL
    CHECK (channel IN ('email', 'sms', 'whatsapp', 'push', 'in_app')),
  provider_key varchar(32) NOT NULL
    CHECK (provider_key IN (
      'resend', 'smtp', 'hubtel_sms', 'arkesel_sms', 'meta_whatsapp', 'fcm_push', 'db_in_app'
    )),
  is_enabled boolean NOT NULL DEFAULT false,
  config_public jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret_ref varchar(128) NULL,
  health_status varchar(24) NOT NULL DEFAULT 'NOT_CONFIGURED'
    CHECK (health_status IN ('READY', 'NOT_CONFIGURED', 'DEGRADED')),
  last_checked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_notification_provider_configs_scope
  ON public.notification_provider_configs (
    COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid),
    channel,
    provider_key
  )
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_notification_provider_configs_updated_at
  BEFORE UPDATE ON public.notification_provider_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 24. notification_deliveries (delivery attempt ledger — no soft-delete)
CREATE TABLE public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  notification_id uuid NULL REFERENCES public.notifications(id) ON DELETE SET NULL,
  channel varchar(24) NOT NULL
    CHECK (channel IN ('email', 'sms', 'whatsapp', 'push', 'in_app')),
  provider_key varchar(32) NOT NULL
    CHECK (provider_key IN (
      'resend', 'smtp', 'hubtel_sms', 'arkesel_sms', 'meta_whatsapp', 'fcm_push', 'db_in_app'
    )),
  recipient_address text NOT NULL,
  status varchar(32) NOT NULL
    CHECK (status IN ('queued', 'sent', 'delivered', 'failed', 'failed_not_configured')),
  provider_message_id text NULL,
  error_code varchar(64) NULL,
  error_message text NULL,
  idempotency_key varchar(128) NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_notification_deliveries_school_status
  ON public.notification_deliveries (school_id, status, created_at DESC);

CREATE TRIGGER trg_notification_deliveries_updated_at
  BEFORE UPDATE ON public.notification_deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 25. payment_provider_configs
CREATE TABLE public.payment_provider_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  provider_key varchar(32) NOT NULL
    CHECK (provider_key IN (
      'paystack', 'mtn_momo', 'telecel_cash', 'at_money', 'bank_transfer', 'manual'
    )),
  display_name text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT false,
  mode varchar(16) NOT NULL DEFAULT 'test'
    CHECK (mode IN ('test', 'live')),
  config_public jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret_ref varchar(128) NULL,
  supported_currencies char(3)[] NOT NULL DEFAULT ARRAY['GHS']::char(3)[]
    CHECK (supported_currencies <@ ARRAY['GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN']::char(3)[]),
  health_status varchar(24) NOT NULL DEFAULT 'NOT_CONFIGURED'
    CHECK (health_status IN ('READY', 'NOT_CONFIGURED', 'DEGRADED')),
  last_checked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_payment_provider_configs_school_provider
  ON public.payment_provider_configs (school_id, provider_key)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_payment_provider_configs_updated_at
  BEFORE UPDATE ON public.payment_provider_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 26. payment_transactions
CREATE TABLE public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NULL REFERENCES public.students(id) ON DELETE SET NULL,
  payer_profile_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider_key varchar(32) NOT NULL
    CHECK (provider_key IN (
      'paystack', 'mtn_momo', 'telecel_cash', 'at_money', 'bank_transfer', 'manual'
    )),
  reference text NOT NULL,
  external_reference text NULL,
  amount numeric(14, 2) NOT NULL
    CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'GHS'
    CHECK (currency IN ('GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN')),
  status varchar(32) NOT NULL
    CHECK (status IN (
      'initialized', 'pending', 'pending_verification', 'succeeded', 'failed', 'cancelled', 'refunded'
    )),
  idempotency_key varchar(128) NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  verified_at timestamptz NULL,
  recorded_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_payment_transactions_reference
  ON public.payment_transactions (reference)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_payment_transactions_idempotency
  ON public.payment_transactions (school_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX idx_payment_transactions_school_status
  ON public.payment_transactions (school_id, status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_payment_transactions_school_student
  ON public.payment_transactions (school_id, student_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 27. file_assets
CREATE TABLE public.file_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  bucket_id varchar(64) NOT NULL
    CHECK (bucket_id IN (
      'school-branding', 'student-documents', 'staff-documents', 'finance-receipts', 'exports-reports'
    )),
  object_path text NOT NULL,
  original_filename text NOT NULL,
  mime_type varchar(128) NOT NULL,
  size_bytes bigint NOT NULL
    CHECK (size_bytes > 0),
  entity_type varchar(64) NOT NULL
    CHECK (entity_type IN ('school', 'student', 'staff', 'receipt', 'export')),
  entity_id uuid NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  checksum_sha256 char(64) NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_file_assets_bucket_path
  ON public.file_assets (bucket_id, object_path)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_file_assets_school_entity
  ON public.file_assets (school_id, entity_type, entity_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_file_assets_updated_at
  BEFORE UPDATE ON public.file_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
