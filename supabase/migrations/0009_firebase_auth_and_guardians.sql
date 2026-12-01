-- 0009_firebase_auth_and_guardians.sql
-- Adds Firebase Auth UID mapping on profiles and Phase 3 tables:
-- guardians, student_guardians, and admissions with strict multi-tenant RLS.

BEGIN;

-- 1. Link Firebase Auth UID to profiles (nullable for local dev / pre-linked accounts)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS firebase_uid varchar(128) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_firebase_uid
  ON public.profiles (firebase_uid)
  WHERE firebase_uid IS NOT NULL AND deleted_at IS NULL;

-- 2. Guardians table (tenant-scoped)
CREATE TABLE IF NOT EXISTS public.guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  profile_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  first_name varchar(80) NOT NULL,
  last_name varchar(80) NOT NULL,
  relationship_default varchar(40) NOT NULL DEFAULT 'parent',
  phone_e164 varchar(20) NOT NULL,
  email text NULL,
  occupation varchar(100) NULL,
  address_line text NULL,
  gps_digital_address varchar(20) NULL,
  is_emergency_contact boolean NOT NULL DEFAULT true,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_guardians_school_deleted
  ON public.guardians (school_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_guardians_profile_id
  ON public.guardians (profile_id)
  WHERE profile_id IS NOT NULL AND deleted_at IS NULL;

CREATE TRIGGER trg_guardians_updated_at
  BEFORE UPDATE ON public.guardians
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Student <-> Guardian link table (strictly same-school)
CREATE TABLE IF NOT EXISTS public.student_guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  guardian_id uuid NOT NULL REFERENCES public.guardians(id) ON DELETE CASCADE,
  relationship varchar(40) NOT NULL DEFAULT 'parent',
  is_primary boolean NOT NULL DEFAULT false,
  can_pickup boolean NOT NULL DEFAULT true,
  receives_fee_notices boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_guardians_pair
  ON public.student_guardians (school_id, student_id, guardian_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_student_guardians_guardian
  ON public.student_guardians (school_id, guardian_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_student_guardians_updated_at
  BEFORE UPDATE ON public.student_guardians
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Admissions applications table (tenant-scoped)
CREATE TABLE IF NOT EXISTS public.admissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  campus_id uuid NULL REFERENCES public.campuses(id) ON DELETE SET NULL,
  academic_year_id uuid NULL REFERENCES public.academic_years(id) ON DELETE SET NULL,
  target_class_id uuid NULL REFERENCES public.classes(id) ON DELETE SET NULL,
  application_number varchar(40) NOT NULL,
  first_name varchar(80) NOT NULL,
  last_name varchar(80) NOT NULL,
  gender varchar(24) NOT NULL
    CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  date_of_birth date NOT NULL,
  guardian_name varchar(160) NOT NULL,
  guardian_phone_e164 varchar(20) NOT NULL,
  guardian_email text NULL,
  previous_school text NULL,
  boarding_preference varchar(16) NOT NULL DEFAULT 'day'
    CHECK (boarding_preference IN ('day', 'boarding')),
  status varchar(24) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'approved', 'rejected', 'enrolled', 'withdrawn')),
  enrolled_student_id uuid NULL REFERENCES public.students(id) ON DELETE SET NULL,
  reviewed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz NULL,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_admissions_school_app_number
  ON public.admissions (school_id, application_number)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_admissions_school_status
  ON public.admissions (school_id, status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_admissions_updated_at
  BEFORE UPDATE ON public.admissions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Enable RLS & define strict multi-tenant policies on all 3 new tables
ALTER TABLE public.guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admissions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.guardians TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_guardians TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admissions TO authenticated;

-- Guardians policies
CREATE POLICY guardians_select_tenant ON public.guardians
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.app_has_permission(school_id, 'students.view')
      OR profile_id = auth.uid()
    )
  );

CREATE POLICY guardians_insert_tenant ON public.guardians
  FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

CREATE POLICY guardians_update_tenant ON public.guardians
  FOR UPDATE TO authenticated
  USING (public.app_has_permission(school_id, 'students.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

-- Student-Guardian link policies
CREATE POLICY student_guardians_select_tenant ON public.student_guardians
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.app_has_permission(school_id, 'students.view')
      OR EXISTS (
        SELECT 1 FROM public.guardians g
         WHERE g.id = student_guardians.guardian_id
           AND g.profile_id = auth.uid()
           AND g.deleted_at IS NULL
      )
    )
  );

CREATE POLICY student_guardians_insert_tenant ON public.student_guardians
  FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

CREATE POLICY student_guardians_update_tenant ON public.student_guardians
  FOR UPDATE TO authenticated
  USING (public.app_has_permission(school_id, 'students.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

-- Admissions policies
CREATE POLICY admissions_select_tenant ON public.admissions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.app_has_permission(school_id, 'admissions.view')
      OR public.app_has_permission(school_id, 'admissions.manage')
      OR public.app_has_permission(school_id, 'students.view')
    )
  );

CREATE POLICY admissions_insert_tenant ON public.admissions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.app_has_permission(school_id, 'admissions.manage')
    OR public.app_has_permission(school_id, 'students.manage')
  );

CREATE POLICY admissions_update_tenant ON public.admissions
  FOR UPDATE TO authenticated
  USING (
    public.app_has_permission(school_id, 'admissions.manage')
    OR public.app_has_permission(school_id, 'admissions.approve')
  )
  WITH CHECK (
    public.app_has_permission(school_id, 'admissions.manage')
    OR public.app_has_permission(school_id, 'admissions.approve')
  );

COMMIT;
