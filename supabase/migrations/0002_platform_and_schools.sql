-- 0002_platform_and_schools.sql
-- Platform organization, subscription plans, tenant schools, subscriptions, campuses, and profiles

-- 1. platform_organizations
CREATE TABLE public.platform_organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(32) NOT NULL,
  name text NOT NULL,
  legal_name text NOT NULL,
  country_code char(2) NOT NULL DEFAULT 'GH'
    CHECK (country_code ~ '^[A-Z]{2}$'),
  dpc_registration_number varchar(64) NULL,
  privacy_officer_email text NULL,
  default_currency char(3) NOT NULL DEFAULT 'GHS'
    CHECK (default_currency IN ('GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_platform_organizations_code
  ON public.platform_organizations (code)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_platform_organizations_updated_at
  BEFORE UPDATE ON public.platform_organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. subscription_plans
CREATE TABLE public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(40) NOT NULL,
  name text NOT NULL,
  billing_cycle varchar(16) NOT NULL
    CHECK (billing_cycle IN ('monthly', 'termly', 'annual', 'custom')),
  base_price numeric(14, 2) NOT NULL
    CHECK (base_price >= 0),
  currency char(3) NOT NULL DEFAULT 'GHS'
    CHECK (currency IN ('GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN')),
  max_students integer NULL
    CHECK (max_students IS NULL OR max_students > 0),
  max_campuses integer NULL
    CHECK (max_campuses IS NULL OR max_campuses > 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_subscription_plans_code
  ON public.subscription_plans (code)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_subscription_plans_active
  ON public.subscription_plans (is_active)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_subscription_plans_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. schools
CREATE TABLE public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_org_id uuid NOT NULL REFERENCES public.platform_organizations(id) ON DELETE RESTRICT,
  code varchar(32) NOT NULL,
  name text NOT NULL,
  short_name varchar(60) NULL,
  slug varchar(80) NOT NULL,
  school_type varchar(24) NOT NULL
    CHECK (school_type IN ('PRESCHOOL', 'BASIC', 'SHS', 'TVET', 'COMBINED', 'INTERNATIONAL')),
  curriculum_framework varchar(24) NOT NULL
    CHECK (curriculum_framework IN ('NACCA_GES', 'WAEC_WASSCE', 'CAMBRIDGE', 'IB', 'CUSTOM')),
  term_system varchar(16) NOT NULL
    CHECK (term_system IN ('TRIMESTER', 'SEMESTER', 'QUARTER')),
  ges_school_code varchar(40) NULL,
  emis_code varchar(40) NULL,
  dpc_registration_number varchar(60) NULL,
  country_code char(2) NOT NULL DEFAULT 'GH'
    CHECK (country_code ~ '^[A-Z]{2}$'),
  region varchar(80) NOT NULL,
  district varchar(100) NULL,
  address_line text NULL,
  gps_digital_address varchar(20) NULL,
  phone_e164 varchar(20) NULL,
  email text NULL,
  website text NULL,
  default_currency char(3) NOT NULL DEFAULT 'GHS'
    CHECK (default_currency IN ('GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN')),
  timezone varchar(64) NOT NULL DEFAULT 'Africa/Accra',
  locale varchar(16) NOT NULL DEFAULT 'en-GH',
  brand_primary_hex char(7) NULL
    CHECK (brand_primary_hex IS NULL OR brand_primary_hex ~ '^#[0-9A-Fa-f]{6}$'),
  brand_accent_hex char(7) NULL
    CHECK (brand_accent_hex IS NULL OR brand_accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  logo_storage_path text NULL,
  motto text NULL,
  branding jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('trial', 'active', 'suspended', 'archived')),
  data_residency_region varchar(32) NOT NULL DEFAULT 'af-south-1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_schools_code
  ON public.schools (code)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_schools_slug
  ON public.schools (slug)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_schools_platform_org_status
  ON public.schools (platform_org_id, status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_schools_updated_at
  BEFORE UPDATE ON public.schools
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. school_subscriptions
CREATE TABLE public.school_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL
    CHECK (status IN ('trialing', 'active', 'past_due', 'grace', 'suspended', 'cancelled')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NULL,
  grace_until timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_school_subscriptions_dates CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX idx_school_subscriptions_school_status
  ON public.school_subscriptions (school_id, status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_school_subscriptions_updated_at
  BEFORE UPDATE ON public.school_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. campuses
CREATE TABLE public.campuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  code varchar(24) NOT NULL,
  name text NOT NULL,
  is_main boolean NOT NULL DEFAULT false,
  region varchar(80) NULL,
  district varchar(100) NULL,
  address_line text NULL,
  gps_digital_address varchar(20) NULL,
  phone_e164 varchar(20) NULL,
  email text NULL,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_campuses_school_code
  ON public.campuses (school_id, code)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_campuses_school_main
  ON public.campuses (school_id)
  WHERE is_main = true AND deleted_at IS NULL;

CREATE INDEX idx_campuses_school_deleted
  ON public.campuses (school_id, deleted_at);

CREATE TRIGGER trg_campuses_updated_at
  BEFORE UPDATE ON public.campuses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 6. profiles (1:1 with auth.users)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  phone_e164 varchar(20) NULL,
  full_name text NOT NULL,
  avatar_path text NULL,
  default_locale varchar(16) NOT NULL DEFAULT 'en-GH',
  account_status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'deactivated')),
  last_login_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_profiles_email
  ON public.profiles (lower(email))
  WHERE deleted_at IS NULL;

CREATE INDEX idx_profiles_account_status
  ON public.profiles (account_status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
