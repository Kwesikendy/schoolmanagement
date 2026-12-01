-- ==============================================================================
-- 0006_rls_policies.sql
-- Helper functions (SECURITY DEFINER), schema/table grants, FORCE RLS, and
-- complete SELECT/INSERT/UPDATE/DELETE policies for all 27 tables.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Schema & Base Role Grants (ensures parity in both Supabase & embedded-postgres)
-- ------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Per-table authenticated DML grants (RLS enforces row-level authorization)
GRANT SELECT, INSERT, UPDATE ON public.platform_organizations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schools TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.campuses TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.academic_years TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.academic_terms TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.departments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.classes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.staff TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.students TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.guardian_students TO authenticated;

-- profiles: authenticated users may never update account_status or soft-delete columns
GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone_e164, avatar_path, default_locale, last_login_at, updated_at)
  ON public.profiles TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.roles TO authenticated;
GRANT SELECT ON public.permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_memberships TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.school_memberships TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.invitations TO authenticated;

-- audit_logs: append-only (SELECT + INSERT only; UPDATE/DELETE revoked + trigger)
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.idempotency_keys TO authenticated;

-- notifications: recipients may only update read_at (+ updated_at)
GRANT SELECT, INSERT ON public.notifications TO authenticated;
GRANT UPDATE (read_at, updated_at) ON public.notifications TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.notification_provider_configs TO authenticated;
GRANT SELECT, INSERT ON public.notification_deliveries TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payment_provider_configs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payment_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.file_assets TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. SECURITY DEFINER RLS Helper Functions
-- Owned by migration runner (`postgres`: SUPERUSER in embedded-pg / BYPASSRLS in Supabase).
-- `SET search_path = public, pg_temp` prevents search-path hijacking & infinite RLS recursion.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.app_is_active_profile()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.account_status = 'active'
        AND p.deleted_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.app_is_platform_member(p_roles text[] DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    public.app_is_active_profile()
    AND EXISTS (
      SELECT 1
      FROM public.platform_memberships pm
      JOIN public.roles r ON r.id = pm.role_id
      WHERE pm.profile_id = auth.uid()
        AND pm.status = 'active'
        AND pm.deleted_at IS NULL
        AND r.scope = 'platform'
        AND r.deleted_at IS NULL
        AND (p_roles IS NULL OR r.key = ANY(p_roles))
    );
$$;

CREATE OR REPLACE FUNCTION public.app_is_school_member(p_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_school_id IS NOT NULL
    AND public.app_is_active_profile()
    AND EXISTS (
      SELECT 1
      FROM public.school_memberships sm
      JOIN public.schools s ON s.id = sm.school_id
      JOIN public.roles r ON r.id = sm.role_id
      WHERE sm.school_id = p_school_id
        AND sm.profile_id = auth.uid()
        AND sm.status = 'active'
        AND sm.deleted_at IS NULL
        AND s.deleted_at IS NULL
        AND s.status IN ('trial', 'active')
        AND r.scope = 'school'
        AND (r.school_id IS NULL OR r.school_id = p_school_id)
        AND r.deleted_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.app_has_permission(p_school_id uuid, p_perm text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_school_id IS NOT NULL
    AND p_perm IS NOT NULL
    AND public.app_is_active_profile()
    AND EXISTS (
      SELECT 1
      FROM public.school_memberships sm
      JOIN public.schools s ON s.id = sm.school_id
      JOIN public.roles r ON r.id = sm.role_id
      JOIN public.role_permissions rp ON rp.role_id = r.id
      JOIN public.permissions p ON p.id = rp.permission_id
      WHERE sm.school_id = p_school_id
        AND sm.profile_id = auth.uid()
        AND sm.status = 'active'
        AND sm.deleted_at IS NULL
        AND s.deleted_at IS NULL
        AND s.status IN ('trial', 'active')
        AND r.scope = 'school'
        AND (r.school_id IS NULL OR r.school_id = p_school_id)
        AND r.deleted_at IS NULL
        AND p.key = p_perm
    );
$$;

CREATE OR REPLACE FUNCTION public.app_is_guardian_of(p_school_id uuid, p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_school_id IS NOT NULL
    AND p_student_id IS NOT NULL
    AND public.app_is_school_member(p_school_id)
    AND EXISTS (
      SELECT 1
      FROM public.guardian_students gs
      WHERE gs.school_id = p_school_id
        AND gs.student_id = p_student_id
        AND gs.guardian_profile_id = auth.uid()
        AND gs.deleted_at IS NULL
    );
$$;

-- Auxiliary SECURITY DEFINER helpers for row-level role scoping, profile co-membership,
-- role/permission scope safety, and entity-scoped file_assets reads.

CREATE OR REPLACE FUNCTION public.app_is_school_role(p_school_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_school_id IS NOT NULL
    AND p_roles IS NOT NULL
    AND public.app_is_active_profile()
    AND EXISTS (
      SELECT 1
      FROM public.school_memberships sm
      JOIN public.schools s ON s.id = sm.school_id
      JOIN public.roles r ON r.id = sm.role_id
      WHERE sm.school_id = p_school_id
        AND sm.profile_id = auth.uid()
        AND sm.status = 'active'
        AND sm.deleted_at IS NULL
        AND s.deleted_at IS NULL
        AND s.status IN ('trial', 'active')
        AND r.scope = 'school'
        AND (r.school_id IS NULL OR r.school_id = p_school_id)
        AND r.deleted_at IS NULL
        AND r.key = ANY(p_roles)
    );
$$;

CREATE OR REPLACE FUNCTION public.app_can_view_profile(p_target_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_target_profile_id IS NOT NULL
    AND (
      p_target_profile_id = auth.uid()
      OR (
        public.app_is_active_profile()
        AND (
          public.app_is_platform_member()
          OR EXISTS (
            SELECT 1
            FROM public.school_memberships sm_target
            WHERE sm_target.profile_id = p_target_profile_id
              AND sm_target.deleted_at IS NULL
              AND public.app_has_permission(sm_target.school_id, 'users.view')
          )
        )
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.app_can_view_role(p_role_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_role_id IS NOT NULL
    AND public.app_is_active_profile()
    AND EXISTS (
      SELECT 1
      FROM public.roles r
      WHERE r.id = p_role_id
        AND r.deleted_at IS NULL
        AND (
          r.school_id IS NULL
          OR public.app_is_school_member(r.school_id)
          OR public.app_is_platform_member()
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.app_can_manage_custom_role(p_role_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_role_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.roles r
      WHERE r.id = p_role_id
        AND r.scope = 'school'
        AND r.school_id IS NOT NULL
        AND r.is_system = false
        AND r.deleted_at IS NULL
        AND public.app_has_permission(r.school_id, 'roles.manage')
    );
$$;

CREATE OR REPLACE FUNCTION public.app_is_school_assignable_permission(p_permission_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_permission_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.permissions p
      WHERE p.id = p_permission_id
        AND p.scope IN ('school', 'both')
    );
$$;

CREATE OR REPLACE FUNCTION public.app_is_valid_school_role_id(p_school_id uuid, p_role_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_school_id IS NOT NULL
    AND p_role_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.roles r
      WHERE r.id = p_role_id
        AND r.scope = 'school'
        AND (r.school_id IS NULL OR r.school_id = p_school_id)
        AND r.deleted_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.app_is_valid_school_campus_id(p_school_id uuid, p_campus_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_campus_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.campuses c
      WHERE c.id = p_campus_id
        AND c.school_id = p_school_id
        AND c.deleted_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.app_can_view_file_asset(
  p_school_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_uploaded_by uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    public.app_is_school_member(p_school_id)
    AND (
      p_uploaded_by = auth.uid()
      OR p_entity_type = 'school'
      OR (
        p_entity_type = 'student'
        AND (
          (
            public.app_has_permission(p_school_id, 'students.view')
            AND NOT public.app_is_school_role(p_school_id, ARRAY['parent_guardian', 'student'])
          )
          OR public.app_is_guardian_of(p_school_id, p_entity_id)
          OR EXISTS (
            SELECT 1
            FROM public.students st
            WHERE st.id = p_entity_id
              AND st.school_id = p_school_id
              AND st.profile_id = auth.uid()
              AND st.deleted_at IS NULL
          )
        )
      )
      OR (
        p_entity_type = 'staff'
        AND (
          public.app_has_permission(p_school_id, 'staff.view')
          OR EXISTS (
            SELECT 1
            FROM public.staff sf
            WHERE sf.id = p_entity_id
              AND sf.school_id = p_school_id
              AND sf.profile_id = auth.uid()
              AND sf.deleted_at IS NULL
          )
        )
      )
      OR (
        p_entity_type = 'receipt'
        AND (
          (
            public.app_has_permission(p_school_id, 'finance.view')
            AND NOT public.app_is_school_role(p_school_id, ARRAY['parent_guardian', 'student'])
          )
          OR EXISTS (
            SELECT 1
            FROM public.payment_transactions pt
            WHERE pt.id = p_entity_id
              AND pt.school_id = p_school_id
              AND pt.deleted_at IS NULL
              AND (
                pt.payer_profile_id = auth.uid()
                OR (pt.student_id IS NOT NULL AND public.app_is_guardian_of(p_school_id, pt.student_id))
              )
          )
        )
      )
      OR (
        p_entity_type = 'export'
        AND (
          public.app_has_permission(p_school_id, 'reports.export')
          OR public.app_has_permission(p_school_id, 'privacy.sar.manage')
        )
      )
    );
$$;

REVOKE ALL ON FUNCTION public.app_is_active_profile() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_platform_member(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_school_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_has_permission(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_guardian_of(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_school_role(uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_can_view_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_can_view_role(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_can_manage_custom_role(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_school_assignable_permission(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_valid_school_role_id(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_valid_school_campus_id(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_can_view_file_asset(uuid, text, uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.app_is_active_profile() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_platform_member(text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_school_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_has_permission(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_guardian_of(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_school_role(uuid, text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_can_view_profile(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_can_view_role(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_can_manage_custom_role(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_school_assignable_permission(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_valid_school_role_id(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_valid_school_campus_id(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_can_view_file_asset(uuid, text, uuid, uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Enable & Force Row Level Security on ALL 27 Tables
-- ------------------------------------------------------------------------------
ALTER TABLE public.platform_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_organizations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans FORCE ROW LEVEL SECURITY;

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schools FORCE ROW LEVEL SECURITY;

ALTER TABLE public.school_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_subscriptions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.campuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campuses FORCE ROW LEVEL SECURITY;

ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years FORCE ROW LEVEL SECURITY;

ALTER TABLE public.academic_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_terms FORCE ROW LEVEL SECURITY;

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff FORCE ROW LEVEL SECURITY;

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students FORCE ROW LEVEL SECURITY;

ALTER TABLE public.guardian_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_students FORCE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.platform_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE public.school_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_provider_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_provider_configs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_deliveries FORCE ROW LEVEL SECURITY;

ALTER TABLE public.payment_provider_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_provider_configs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.file_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_assets FORCE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 4. RLS Policies — Group A: Platform & Tenant Hierarchy (12 Tables)
-- ------------------------------------------------------------------------------

-- 1. platform_organizations
CREATE POLICY platform_organizations_select
  ON public.platform_organizations FOR SELECT TO authenticated
  USING (public.app_is_platform_member());

CREATE POLICY platform_organizations_insert
  ON public.platform_organizations FOR INSERT TO authenticated
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin']));

CREATE POLICY platform_organizations_update
  ON public.platform_organizations FOR UPDATE TO authenticated
  USING (public.app_is_platform_member(ARRAY['platform_super_admin']))
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin']));

-- 2. subscription_plans
CREATE POLICY subscription_plans_select
  ON public.subscription_plans FOR SELECT TO authenticated
  USING (
    public.app_is_active_profile()
    AND (
      (is_active = true AND deleted_at IS NULL)
      OR public.app_is_platform_member()
    )
  );

CREATE POLICY subscription_plans_insert
  ON public.subscription_plans FOR INSERT TO authenticated
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_billing']));

CREATE POLICY subscription_plans_update
  ON public.subscription_plans FOR UPDATE TO authenticated
  USING (public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_billing']))
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_billing']));

CREATE POLICY subscription_plans_delete
  ON public.subscription_plans FOR DELETE TO authenticated
  USING (public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_billing']));

-- 3. schools
CREATE POLICY schools_select
  ON public.schools FOR SELECT TO authenticated
  USING (
    public.app_is_platform_member()
    OR (deleted_at IS NULL AND public.app_is_school_member(id))
  );

CREATE POLICY schools_insert
  ON public.schools FOR INSERT TO authenticated
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin']));

CREATE POLICY schools_update
  ON public.schools FOR UPDATE TO authenticated
  USING (
    public.app_is_platform_member(ARRAY['platform_super_admin'])
    OR (deleted_at IS NULL AND public.app_has_permission(id, 'school.settings.manage'))
  )
  WITH CHECK (
    public.app_is_platform_member(ARRAY['platform_super_admin'])
    OR (deleted_at IS NULL AND public.app_has_permission(id, 'school.settings.manage'))
  );

CREATE POLICY schools_delete
  ON public.schools FOR DELETE TO authenticated
  USING (public.app_is_platform_member(ARRAY['platform_super_admin']));

-- 4. school_subscriptions
CREATE POLICY school_subscriptions_select
  ON public.school_subscriptions FOR SELECT TO authenticated
  USING (
    public.app_is_platform_member()
    OR (deleted_at IS NULL AND public.app_has_permission(school_id, 'school.settings.view'))
  );

CREATE POLICY school_subscriptions_insert
  ON public.school_subscriptions FOR INSERT TO authenticated
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_billing']));

CREATE POLICY school_subscriptions_update
  ON public.school_subscriptions FOR UPDATE TO authenticated
  USING (public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_billing']))
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_billing']));

CREATE POLICY school_subscriptions_delete
  ON public.school_subscriptions FOR DELETE TO authenticated
  USING (public.app_is_platform_member(ARRAY['platform_super_admin']));

-- 5. campuses (DELETE denied; soft-delete via UPDATE)
CREATE POLICY campuses_select
  ON public.campuses FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));

CREATE POLICY campuses_insert
  ON public.campuses FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'campuses.manage'));

CREATE POLICY campuses_update
  ON public.campuses FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'campuses.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'campuses.manage'));

-- 6. academic_years (DELETE denied; soft-delete via UPDATE)
CREATE POLICY academic_years_select
  ON public.academic_years FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));

CREATE POLICY academic_years_insert
  ON public.academic_years FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

CREATE POLICY academic_years_update
  ON public.academic_years FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

-- 7. academic_terms (DELETE denied; soft-delete via UPDATE)
CREATE POLICY academic_terms_select
  ON public.academic_terms FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));

CREATE POLICY academic_terms_insert
  ON public.academic_terms FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

CREATE POLICY academic_terms_update
  ON public.academic_terms FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

-- 8. departments (DELETE denied; soft-delete via UPDATE)
CREATE POLICY departments_select
  ON public.departments FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));

CREATE POLICY departments_insert
  ON public.departments FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

CREATE POLICY departments_update
  ON public.departments FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

-- 9. classes (DELETE denied; soft-delete via UPDATE)
CREATE POLICY classes_select
  ON public.classes FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_is_school_member(school_id));

CREATE POLICY classes_insert
  ON public.classes FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

CREATE POLICY classes_update
  ON public.classes FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'academics.setup.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'academics.setup.manage'));

-- 10. staff (DELETE denied; soft-delete via UPDATE)
CREATE POLICY staff_select
  ON public.staff FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.app_has_permission(school_id, 'staff.view')
      OR (profile_id = auth.uid() AND public.app_is_school_member(school_id))
    )
  );

CREATE POLICY staff_insert
  ON public.staff FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'staff.manage'));

CREATE POLICY staff_update
  ON public.staff FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'staff.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'staff.manage'));

-- 11. students (parent_guardian scoped to wards; student scoped to self; DELETE denied)
CREATE POLICY students_select
  ON public.students FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (
        public.app_has_permission(school_id, 'students.view')
        AND NOT public.app_is_school_role(school_id, ARRAY['parent_guardian', 'student'])
      )
      OR public.app_is_guardian_of(school_id, id)
      OR (profile_id = auth.uid() AND public.app_is_school_member(school_id))
    )
  );

CREATE POLICY students_insert
  ON public.students FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

CREATE POLICY students_update
  ON public.students FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'students.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

-- 12. guardian_students (DELETE denied; soft-delete via UPDATE)
CREATE POLICY guardian_students_select
  ON public.guardian_students FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (guardian_profile_id = auth.uid() AND public.app_is_school_member(school_id))
      OR (
        public.app_has_permission(school_id, 'students.view')
        AND NOT public.app_is_school_role(school_id, ARRAY['parent_guardian', 'student'])
      )
    )
  );

CREATE POLICY guardian_students_insert
  ON public.guardian_students FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

CREATE POLICY guardian_students_update
  ON public.guardian_students FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'students.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'students.manage'));

-- ------------------------------------------------------------------------------
-- 5. RLS Policies — Group B: Auth, RBAC, Invitations & Security (9 Tables)
-- ------------------------------------------------------------------------------

-- 13. profiles (DELETE denied; column-level UPDATE prevents account_status escalation)
CREATE POLICY profiles_select
  ON public.profiles FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_can_view_profile(id));

CREATE POLICY profiles_insert
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (
    id = auth.uid()
    AND account_status = 'active'
    AND deleted_at IS NULL
  );

CREATE POLICY profiles_update
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() AND deleted_at IS NULL)
  WITH CHECK (id = auth.uid() AND deleted_at IS NULL);

-- 14. roles
CREATE POLICY roles_select
  ON public.roles FOR SELECT TO authenticated
  USING (
    public.app_is_active_profile()
    AND deleted_at IS NULL
    AND (
      school_id IS NULL
      OR public.app_is_school_member(school_id)
      OR public.app_is_platform_member()
    )
  );

CREATE POLICY roles_insert
  ON public.roles FOR INSERT TO authenticated
  WITH CHECK (
    scope = 'school'
    AND school_id IS NOT NULL
    AND is_system = false
    AND public.app_has_permission(school_id, 'roles.manage')
  );

CREATE POLICY roles_update
  ON public.roles FOR UPDATE TO authenticated
  USING (
    scope = 'school'
    AND school_id IS NOT NULL
    AND is_system = false
    AND deleted_at IS NULL
    AND public.app_has_permission(school_id, 'roles.manage')
  )
  WITH CHECK (
    scope = 'school'
    AND school_id IS NOT NULL
    AND is_system = false
    AND public.app_has_permission(school_id, 'roles.manage')
  );

CREATE POLICY roles_delete
  ON public.roles FOR DELETE TO authenticated
  USING (
    scope = 'school'
    AND school_id IS NOT NULL
    AND is_system = false
    AND public.app_has_permission(school_id, 'roles.manage')
  );

-- 15. permissions (read-only global catalog for authenticated users)
CREATE POLICY permissions_select
  ON public.permissions FOR SELECT TO authenticated
  USING (public.app_is_active_profile());

-- 16. role_permissions
CREATE POLICY role_permissions_select
  ON public.role_permissions FOR SELECT TO authenticated
  USING (public.app_can_view_role(role_id));

CREATE POLICY role_permissions_insert
  ON public.role_permissions FOR INSERT TO authenticated
  WITH CHECK (
    public.app_can_manage_custom_role(role_id)
    AND public.app_is_school_assignable_permission(permission_id)
  );

CREATE POLICY role_permissions_update
  ON public.role_permissions FOR UPDATE TO authenticated
  USING (public.app_can_manage_custom_role(role_id))
  WITH CHECK (
    public.app_can_manage_custom_role(role_id)
    AND public.app_is_school_assignable_permission(permission_id)
  );

CREATE POLICY role_permissions_delete
  ON public.role_permissions FOR DELETE TO authenticated
  USING (public.app_can_manage_custom_role(role_id));

-- 17. platform_memberships
CREATE POLICY platform_memberships_select
  ON public.platform_memberships FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (profile_id = auth.uid() AND public.app_is_active_profile())
      OR public.app_is_platform_member()
    )
  );

CREATE POLICY platform_memberships_insert
  ON public.platform_memberships FOR INSERT TO authenticated
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin']));

CREATE POLICY platform_memberships_update
  ON public.platform_memberships FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_is_platform_member(ARRAY['platform_super_admin']))
  WITH CHECK (public.app_is_platform_member(ARRAY['platform_super_admin']));

CREATE POLICY platform_memberships_delete
  ON public.platform_memberships FOR DELETE TO authenticated
  USING (public.app_is_platform_member(ARRAY['platform_super_admin']));

-- 18. school_memberships (DELETE denied; soft-delete via UPDATE)
CREATE POLICY school_memberships_select
  ON public.school_memberships FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      profile_id = auth.uid()
      OR public.app_has_permission(school_id, 'users.view')
      OR public.app_is_platform_member()
    )
  );

CREATE POLICY school_memberships_insert
  ON public.school_memberships FOR INSERT TO authenticated
  WITH CHECK (
    public.app_is_valid_school_role_id(school_id, role_id)
    AND (
      public.app_has_permission(school_id, 'users.invite')
      OR public.app_is_platform_member(ARRAY['platform_super_admin'])
    )
  );

CREATE POLICY school_memberships_update
  ON public.school_memberships FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.app_has_permission(school_id, 'users.manage')
      OR public.app_has_permission(school_id, 'users.suspend')
      OR public.app_has_permission(school_id, 'roles.manage')
      OR public.app_is_platform_member(ARRAY['platform_super_admin'])
    )
  )
  WITH CHECK (
    public.app_is_valid_school_role_id(school_id, role_id)
    AND (
      public.app_has_permission(school_id, 'users.manage')
      OR public.app_has_permission(school_id, 'users.suspend')
      OR public.app_has_permission(school_id, 'roles.manage')
      OR public.app_is_platform_member(ARRAY['platform_super_admin'])
    )
  );

-- 19. invitations (DELETE denied)
CREATE POLICY invitations_select
  ON public.invitations FOR SELECT TO authenticated
  USING (
    public.app_has_permission(school_id, 'users.view')
    OR public.app_is_platform_member(ARRAY['platform_super_admin'])
  );

CREATE POLICY invitations_insert
  ON public.invitations FOR INSERT TO authenticated
  WITH CHECK (
    public.app_is_valid_school_role_id(school_id, role_id)
    AND public.app_is_valid_school_campus_id(school_id, campus_id)
    AND invited_by = auth.uid()
    AND (
      public.app_has_permission(school_id, 'users.invite')
      OR public.app_is_platform_member(ARRAY['platform_super_admin'])
    )
  );

CREATE POLICY invitations_update
  ON public.invitations FOR UPDATE TO authenticated
  USING (
    public.app_has_permission(school_id, 'users.invite')
    OR public.app_is_platform_member(ARRAY['platform_super_admin'])
  )
  WITH CHECK (
    public.app_is_valid_school_role_id(school_id, role_id)
    AND public.app_is_valid_school_campus_id(school_id, campus_id)
    AND (
      public.app_has_permission(school_id, 'users.invite')
      OR public.app_is_platform_member(ARRAY['platform_super_admin'])
    )
  );

-- 20. audit_logs (IMMUTABLE: ZERO UPDATE/DELETE policies + BEFORE UPDATE OR DELETE trigger)
CREATE POLICY audit_logs_select
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (school_id IS NOT NULL AND public.app_has_permission(school_id, 'audit.view'))
    OR public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_support'])
  );

CREATE POLICY audit_logs_insert
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (
    public.app_is_active_profile()
    AND actor_id = auth.uid()
    AND (
      school_id IS NULL
      OR public.app_is_school_member(school_id)
      OR public.app_is_platform_member()
    )
  );

-- 21. idempotency_keys
CREATE POLICY idempotency_keys_select
  ON public.idempotency_keys FOR SELECT TO authenticated
  USING (
    public.app_is_active_profile()
    AND actor_id = auth.uid()
    AND (school_id IS NULL OR public.app_is_school_member(school_id))
  );

CREATE POLICY idempotency_keys_insert
  ON public.idempotency_keys FOR INSERT TO authenticated
  WITH CHECK (
    public.app_is_active_profile()
    AND actor_id = auth.uid()
    AND (school_id IS NULL OR public.app_is_school_member(school_id))
  );

CREATE POLICY idempotency_keys_update
  ON public.idempotency_keys FOR UPDATE TO authenticated
  USING (
    public.app_is_active_profile()
    AND actor_id = auth.uid()
    AND (school_id IS NULL OR public.app_is_school_member(school_id))
  )
  WITH CHECK (
    public.app_is_active_profile()
    AND actor_id = auth.uid()
    AND (school_id IS NULL OR public.app_is_school_member(school_id))
  );

CREATE POLICY idempotency_keys_delete
  ON public.idempotency_keys FOR DELETE TO authenticated
  USING (
    public.app_is_active_profile()
    AND actor_id = auth.uid()
    AND (school_id IS NULL OR public.app_is_school_member(school_id))
  );

-- ------------------------------------------------------------------------------
-- 6. RLS Policies — Group C: Notifications, Payments & Storage (6 Tables)
-- ------------------------------------------------------------------------------

-- 22. notifications (DELETE denied; recipient UPDATE restricted to read_at)
CREATE POLICY notifications_select
  ON public.notifications FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND recipient_profile_id = auth.uid()
    AND public.app_is_school_member(school_id)
  );

CREATE POLICY notifications_insert
  ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'communications.send'));

CREATE POLICY notifications_update
  ON public.notifications FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND recipient_profile_id = auth.uid()
    AND public.app_is_school_member(school_id)
  )
  WITH CHECK (
    recipient_profile_id = auth.uid()
    AND public.app_is_school_member(school_id)
  );

-- 23. notification_provider_configs (DELETE denied; soft-delete via UPDATE)
CREATE POLICY notification_provider_configs_select
  ON public.notification_provider_configs FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (school_id IS NOT NULL AND public.app_has_permission(school_id, 'integrations.view'))
      OR (school_id IS NULL AND public.app_is_platform_member(ARRAY['platform_super_admin', 'platform_support']))
    )
  );

CREATE POLICY notification_provider_configs_insert
  ON public.notification_provider_configs FOR INSERT TO authenticated
  WITH CHECK (
    (school_id IS NOT NULL AND public.app_has_permission(school_id, 'integrations.manage'))
    OR (school_id IS NULL AND public.app_is_platform_member(ARRAY['platform_super_admin']))
  );

CREATE POLICY notification_provider_configs_update
  ON public.notification_provider_configs FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (school_id IS NOT NULL AND public.app_has_permission(school_id, 'integrations.manage'))
      OR (school_id IS NULL AND public.app_is_platform_member(ARRAY['platform_super_admin']))
    )
  )
  WITH CHECK (
    (school_id IS NOT NULL AND public.app_has_permission(school_id, 'integrations.manage'))
    OR (school_id IS NULL AND public.app_is_platform_member(ARRAY['platform_super_admin']))
  );

-- 24. notification_deliveries (UPDATE server-only via service_role; DELETE denied)
CREATE POLICY notification_deliveries_select
  ON public.notification_deliveries FOR SELECT TO authenticated
  USING (
    public.app_has_permission(school_id, 'integrations.view')
    OR public.app_has_permission(school_id, 'communications.send')
  );

CREATE POLICY notification_deliveries_insert
  ON public.notification_deliveries FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'communications.send'));

-- 25. payment_provider_configs (DELETE denied; soft-delete via UPDATE)
CREATE POLICY payment_provider_configs_select
  ON public.payment_provider_configs FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'integrations.view'));

CREATE POLICY payment_provider_configs_insert
  ON public.payment_provider_configs FOR INSERT TO authenticated
  WITH CHECK (public.app_has_permission(school_id, 'integrations.manage'));

CREATE POLICY payment_provider_configs_update
  ON public.payment_provider_configs FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'integrations.manage'))
  WITH CHECK (public.app_has_permission(school_id, 'integrations.manage'));

-- 26. payment_transactions (DELETE denied; parents scoped to own/ward payments)
CREATE POLICY payment_transactions_select
  ON public.payment_transactions FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (
        public.app_has_permission(school_id, 'finance.view')
        AND NOT public.app_is_school_role(school_id, ARRAY['parent_guardian', 'student'])
      )
      OR (payer_profile_id = auth.uid() AND public.app_is_school_member(school_id))
      OR (student_id IS NOT NULL AND public.app_is_guardian_of(school_id, student_id))
    )
  );

CREATE POLICY payment_transactions_insert
  ON public.payment_transactions FOR INSERT TO authenticated
  WITH CHECK (
    public.app_has_permission(school_id, 'finance.collect')
    AND (
      NOT public.app_is_school_role(school_id, ARRAY['parent_guardian', 'student'])
      OR (
        payer_profile_id = auth.uid()
        AND (student_id IS NULL OR public.app_is_guardian_of(school_id, student_id))
      )
    )
  );

CREATE POLICY payment_transactions_update
  ON public.payment_transactions FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND public.app_has_permission(school_id, 'finance.reconcile'))
  WITH CHECK (public.app_has_permission(school_id, 'finance.reconcile'));

-- 27. file_assets (DELETE denied; soft-delete via UPDATE)
CREATE POLICY file_assets_select
  ON public.file_assets FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND public.app_can_view_file_asset(school_id, entity_type, entity_id, uploaded_by)
  );

CREATE POLICY file_assets_insert
  ON public.file_assets FOR INSERT TO authenticated
  WITH CHECK (
    public.app_has_permission(school_id, 'storage.signed_url.issue')
    AND uploaded_by = auth.uid()
    AND object_path LIKE (school_id::text || '/%')
    AND object_path !~ '(\.\.|\\)'
  );

CREATE POLICY file_assets_update
  ON public.file_assets FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND public.app_has_permission(school_id, 'storage.signed_url.issue')
    AND (
      uploaded_by = auth.uid()
      OR NOT public.app_is_school_role(school_id, ARRAY['parent_guardian', 'student'])
    )
  )
  WITH CHECK (
    public.app_has_permission(school_id, 'storage.signed_url.issue')
    AND object_path LIKE (school_id::text || '/%')
    AND object_path !~ '(\.\.|\\)'
  );
