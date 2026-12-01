-- 0010_academic_management.sql
-- Phase 4: Subjects, Attendance, Configurable Grading Scales, Examinations,
-- Student Scores (immutable once published), and Assignments with strict RLS.

BEGIN;

-- 1. Subjects (school-configurable)
CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  department_id uuid NULL REFERENCES public.departments(id) ON DELETE SET NULL,
  code varchar(24) NOT NULL,
  name varchar(120) NOT NULL,
  is_core boolean NOT NULL DEFAULT true,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subjects_school_code
  ON public.subjects (school_id, code)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_subjects_updated_at
  BEFORE UPDATE ON public.subjects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Attendance Sessions
CREATE TABLE IF NOT EXISTS public.attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  academic_term_id uuid NULL REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  session_date date NOT NULL,
  marked_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('open', 'submitted')),
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_sessions_class_date
  ON public.attendance_sessions (school_id, class_id, session_date)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_attendance_sessions_updated_at
  BEFORE UPDATE ON public.attendance_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Attendance Records
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL
    CHECK (status IN ('present', 'absent', 'late', 'excused')),
  remarks text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_records_session_student
  ON public.attendance_records (session_id, student_id);

CREATE INDEX IF NOT EXISTS idx_attendance_records_school_student
  ON public.attendance_records (school_id, student_id);

CREATE TRIGGER trg_attendance_records_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Configurable Grading Scales (per school)
CREATE TABLE IF NOT EXISTS public.grading_scales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name varchar(120) NOT NULL,
  pass_mark numeric(5, 2) NOT NULL DEFAULT 50.00
    CHECK (pass_mark >= 0 AND pass_mark <= 100),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_grading_scales_school
  ON public.grading_scales (school_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_grading_scales_updated_at
  BEFORE UPDATE ON public.grading_scales
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Grade Bands (score ranges -> grade letter / point / description)
CREATE TABLE IF NOT EXISTS public.grade_bands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  grading_scale_id uuid NOT NULL REFERENCES public.grading_scales(id) ON DELETE CASCADE,
  min_score numeric(5, 2) NOT NULL CHECK (min_score >= 0 AND min_score <= 100),
  max_score numeric(5, 2) NOT NULL CHECK (max_score >= 0 AND max_score <= 100 AND max_score >= min_score),
  grade_letter varchar(12) NOT NULL,
  grade_point numeric(4, 2) NULL,
  description varchar(80) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_grade_bands_scale
  ON public.grade_bands (grading_scale_id, sort_order);

-- 6. Examinations (with explicit approval & publication workflow)
CREATE TABLE IF NOT EXISTS public.examinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  academic_term_id uuid NULL REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  grading_scale_id uuid NOT NULL REFERENCES public.grading_scales(id) ON DELETE RESTRICT,
  name varchar(140) NOT NULL,
  ca_weight numeric(5, 2) NOT NULL DEFAULT 30.00 CHECK (ca_weight >= 0 AND ca_weight <= 100),
  exam_weight numeric(5, 2) NOT NULL DEFAULT 70.00 CHECK (exam_weight >= 0 AND exam_weight <= 100),
  status varchar(16) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'approved', 'published')),
  approved_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz NULL,
  published_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK (ca_weight + exam_weight = 100.00)
);

CREATE INDEX IF NOT EXISTS idx_examinations_school_status
  ON public.examinations (school_id, status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_examinations_updated_at
  BEFORE UPDATE ON public.examinations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Student Scores (protected against silent edits after publication)
CREATE TABLE IF NOT EXISTS public.student_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  examination_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  ca_score numeric(5, 2) NOT NULL DEFAULT 0 CHECK (ca_score >= 0 AND ca_score <= 100),
  exam_score numeric(5, 2) NOT NULL DEFAULT 0 CHECK (exam_score >= 0 AND exam_score <= 100),
  total_score numeric(5, 2) NOT NULL DEFAULT 0 CHECK (total_score >= 0 AND total_score <= 100),
  grade_letter varchar(12) NULL,
  grade_description varchar(80) NULL,
  entered_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_scores_exam_student_subject
  ON public.student_scores (examination_id, student_id, subject_id);

CREATE INDEX IF NOT EXISTS idx_student_scores_school_exam
  ON public.student_scores (school_id, examination_id);

CREATE TRIGGER trg_student_scores_updated_at
  BEFORE UPDATE ON public.student_scores
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_published_score_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status INTO v_status FROM public.examinations WHERE id = COALESCE(NEW.examination_id, OLD.examination_id);
  IF v_status = 'published' THEN
    RAISE EXCEPTION 'Cannot silently modify scores for a published examination';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_student_scores_guard_published
  BEFORE INSERT OR UPDATE OR DELETE ON public.student_scores
  FOR EACH ROW EXECUTE FUNCTION public.prevent_published_score_mutation();

-- 8. Assignments / Homework
CREATE TABLE IF NOT EXISTS public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  title varchar(160) NOT NULL,
  instructions text NOT NULL DEFAULT '',
  due_at timestamptz NOT NULL,
  max_score numeric(5, 2) NOT NULL DEFAULT 100.00 CHECK (max_score > 0),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL DEFAULT 'published'
    CHECK (status IN ('draft', 'published', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_assignments_school_class
  ON public.assignments (school_id, class_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_assignments_updated_at
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Enable RLS & define tenant policies on all 8 Phase 4 tables
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_scales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_bands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.subjects,
  public.attendance_sessions,
  public.attendance_records,
  public.grading_scales,
  public.grade_bands,
  public.examinations,
  public.student_scores,
  public.assignments
TO authenticated;

-- Subjects
CREATE POLICY subjects_select_tenant ON public.subjects
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY subjects_manage_tenant ON public.subjects
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

-- Attendance Sessions & Records
CREATE POLICY attendance_sessions_select_tenant ON public.attendance_sessions
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'attendance.view'));
CREATE POLICY attendance_sessions_manage_tenant ON public.attendance_sessions
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'attendance.mark'))
  WITH CHECK (public.app_has_permission(school_id, 'attendance.mark'));

CREATE POLICY attendance_records_select_tenant ON public.attendance_records
  FOR SELECT TO authenticated
  USING (public.app_has_permission(school_id, 'attendance.view'));
CREATE POLICY attendance_records_manage_tenant ON public.attendance_records
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'attendance.mark'))
  WITH CHECK (public.app_has_permission(school_id, 'attendance.mark'));

-- Grading Scales & Grade Bands
CREATE POLICY grading_scales_select_tenant ON public.grading_scales
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY grading_scales_manage_tenant ON public.grading_scales
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

CREATE POLICY grade_bands_select_tenant ON public.grade_bands
  FOR SELECT TO authenticated
  USING (public.app_is_school_member(school_id));
CREATE POLICY grade_bands_manage_tenant ON public.grade_bands
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

-- Examinations & Scores
CREATE POLICY examinations_select_tenant ON public.examinations
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'results.view'));
CREATE POLICY examinations_manage_tenant ON public.examinations
  FOR ALL TO authenticated
  USING (
    public.app_has_permission(school_id, 'results.enter')
    OR public.app_has_permission(school_id, 'results.approve')
    OR public.app_has_permission(school_id, 'results.publish')
  )
  WITH CHECK (
    public.app_has_permission(school_id, 'results.enter')
    OR public.app_has_permission(school_id, 'results.approve')
    OR public.app_has_permission(school_id, 'results.publish')
  );

CREATE POLICY student_scores_select_tenant ON public.student_scores
  FOR SELECT TO authenticated
  USING (public.app_has_permission(school_id, 'results.view'));
CREATE POLICY student_scores_manage_tenant ON public.student_scores
  FOR ALL TO authenticated
  USING (public.app_has_permission(school_id, 'results.enter'))
  WITH CHECK (public.app_has_permission(school_id, 'results.enter'));

-- Assignments
CREATE POLICY assignments_select_tenant ON public.assignments
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));
CREATE POLICY assignments_manage_tenant ON public.assignments
  FOR ALL TO authenticated
  USING (
    public.app_has_permission(school_id, 'academics.setup.manage')
    OR public.app_has_permission(school_id, 'results.enter')
  )
  WITH CHECK (
    public.app_has_permission(school_id, 'academics.setup.manage')
    OR public.app_has_permission(school_id, 'results.enter')
  );

COMMIT;
