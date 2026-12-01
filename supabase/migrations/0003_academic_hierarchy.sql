-- 0003_academic_hierarchy.sql
-- Academic cycles, departments, classes, staff, students, and guardian links

-- 7. academic_years
CREATE TABLE public.academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name varchar(40) NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  status varchar(16) NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'active', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_academic_years_dates CHECK (end_date > start_date)
);

CREATE UNIQUE INDEX uq_academic_years_school_name
  ON public.academic_years (school_id, name)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_academic_years_school_current
  ON public.academic_years (school_id)
  WHERE is_current = true AND deleted_at IS NULL;

CREATE INDEX idx_academic_years_school_deleted
  ON public.academic_years (school_id, deleted_at);

CREATE TRIGGER trg_academic_years_updated_at
  BEFORE UPDATE ON public.academic_years
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 8. academic_terms
CREATE TABLE public.academic_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  name varchar(60) NOT NULL,
  sequence_no smallint NOT NULL
    CHECK (sequence_no > 0),
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  status varchar(16) NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'active', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_academic_terms_dates CHECK (end_date > start_date)
);

CREATE UNIQUE INDEX uq_academic_terms_year_seq
  ON public.academic_terms (school_id, academic_year_id, sequence_no)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_academic_terms_school_current
  ON public.academic_terms (school_id)
  WHERE is_current = true AND deleted_at IS NULL;

CREATE INDEX idx_academic_terms_school_year
  ON public.academic_terms (school_id, academic_year_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_academic_terms_updated_at
  BEFORE UPDATE ON public.academic_terms
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 9. departments (head_staff_id FK deferred until staff table exists)
CREATE TABLE public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  campus_id uuid NULL REFERENCES public.campuses(id) ON DELETE SET NULL,
  code varchar(24) NOT NULL,
  name text NOT NULL,
  head_staff_id uuid NULL,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_departments_school_code
  ON public.departments (school_id, code)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_departments_school_deleted
  ON public.departments (school_id, deleted_at);

CREATE TRIGGER trg_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 10. classes (class_teacher_staff_id FK deferred until staff table exists)
CREATE TABLE public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  campus_id uuid NULL REFERENCES public.campuses(id) ON DELETE SET NULL,
  academic_year_id uuid NULL REFERENCES public.academic_years(id) ON DELETE SET NULL,
  department_id uuid NULL REFERENCES public.departments(id) ON DELETE SET NULL,
  code varchar(24) NOT NULL,
  name varchar(80) NOT NULL,
  grade_level varchar(40) NOT NULL,
  stream varchar(60) NULL,
  capacity integer NULL
    CHECK (capacity IS NULL OR capacity > 0),
  class_teacher_staff_id uuid NULL,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_classes_school_code
  ON public.classes (school_id, code)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_classes_school_year
  ON public.classes (school_id, academic_year_id)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_classes_school_deleted
  ON public.classes (school_id, deleted_at);

CREATE TRIGGER trg_classes_updated_at
  BEFORE UPDATE ON public.classes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 11. staff
CREATE TABLE public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  campus_id uuid NULL REFERENCES public.campuses(id) ON DELETE SET NULL,
  profile_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  department_id uuid NULL REFERENCES public.departments(id) ON DELETE SET NULL,
  staff_number varchar(40) NOT NULL,
  first_name varchar(80) NOT NULL,
  middle_name varchar(80) NULL,
  last_name varchar(80) NOT NULL,
  gender varchar(24) NOT NULL
    CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  date_of_birth date NULL,
  phone_e164 varchar(20) NULL,
  email text NULL,
  region varchar(80) NULL,
  district varchar(100) NULL,
  gps_digital_address varchar(20) NULL,
  ghana_card_masked varchar(32) NULL,
  ghana_card_hash char(64) NULL,
  ssnit_number_masked varchar(32) NULL,
  tin_number_masked varchar(32) NULL,
  ges_staff_id varchar(40) NULL,
  ntc_license_number varchar(40) NULL,
  employment_type varchar(24) NOT NULL DEFAULT 'full_time'
    CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'national_service')),
  designation varchar(100) NOT NULL,
  hire_date date NULL,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'on_leave', 'suspended', 'terminated')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_staff_school_staff_number
  ON public.staff (school_id, staff_number)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_staff_school_profile
  ON public.staff (school_id, profile_id)
  WHERE profile_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX idx_staff_school_deleted
  ON public.staff (school_id, deleted_at);

CREATE TRIGGER trg_staff_updated_at
  BEFORE UPDATE ON public.staff
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 12. students
CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  campus_id uuid NULL REFERENCES public.campuses(id) ON DELETE SET NULL,
  profile_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  current_class_id uuid NULL REFERENCES public.classes(id) ON DELETE SET NULL,
  admission_number varchar(40) NOT NULL,
  first_name varchar(80) NOT NULL,
  middle_name varchar(80) NULL,
  last_name varchar(80) NOT NULL,
  gender varchar(24) NOT NULL
    CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  date_of_birth date NOT NULL,
  nationality char(2) NOT NULL DEFAULT 'GH'
    CHECK (nationality ~ '^[A-Z]{2}$'),
  region varchar(80) NULL,
  district varchar(100) NULL,
  gps_digital_address varchar(20) NULL,
  nhis_number_masked varchar(32) NULL,
  ghana_card_masked varchar(32) NULL,
  bece_index_number varchar(20) NULL,
  wassce_index_number varchar(20) NULL,
  admission_date date NULL,
  boarding_status varchar(16) NOT NULL DEFAULT 'day'
    CHECK (boarding_status IN ('day', 'boarding')),
  enrollment_status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (enrollment_status IN ('applicant', 'active', 'graduated', 'transferred', 'withdrawn', 'suspended')),
  guardian_consent_at timestamptz NULL,
  guardian_consent_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  anonymized_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_students_school_admission_number
  ON public.students (school_id, admission_number)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_students_school_profile
  ON public.students (school_id, profile_id)
  WHERE profile_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX idx_students_school_class_status
  ON public.students (school_id, current_class_id, enrollment_status)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_students_school_deleted
  ON public.students (school_id, deleted_at);

CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 13. guardian_students
CREATE TABLE public.guardian_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  guardian_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  relationship varchar(24) NOT NULL
    CHECK (relationship IN ('mother', 'father', 'guardian', 'sponsor')),
  is_primary_contact boolean NOT NULL DEFAULT false,
  is_fee_payer boolean NOT NULL DEFAULT false,
  can_pickup boolean NOT NULL DEFAULT false,
  consent_granted boolean NOT NULL DEFAULT false,
  consent_granted_at timestamptz NULL,
  consent_revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_guardian_students_link
  ON public.guardian_students (school_id, guardian_profile_id, student_id)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_guardian_students_student
  ON public.guardian_students (school_id, student_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_guardian_students_updated_at
  BEFORE UPDATE ON public.guardian_students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Deferred foreign keys resolving staff <-> departments and staff <-> classes cycles
ALTER TABLE public.departments
  ADD CONSTRAINT fk_departments_head_staff
  FOREIGN KEY (head_staff_id) REFERENCES public.staff(id) ON DELETE SET NULL;

ALTER TABLE public.classes
  ADD CONSTRAINT fk_classes_class_teacher_staff
  FOREIGN KEY (class_teacher_staff_id) REFERENCES public.staff(id) ON DELETE SET NULL;
