-- 0004_rbac_and_audit.sql
-- Roles, permissions, memberships, invitations, immutable audit logs, and idempotency keys

-- 14. roles
CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope varchar(16) NOT NULL
    CHECK (scope IN ('platform', 'school')),
  school_id uuid NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  key varchar(64) NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_system boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_roles_scope_school CHECK (
    (scope = 'platform' AND school_id IS NULL) OR (scope = 'school')
  )
);

CREATE UNIQUE INDEX uq_roles_scope_school_key
  ON public.roles (
    scope,
    COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid),
    key
  )
  WHERE deleted_at IS NULL;

CREATE INDEX idx_roles_school_deleted
  ON public.roles (school_id, deleted_at);

CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 15. permissions (immutable system catalog)
CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key varchar(100) UNIQUE NOT NULL,
  domain varchar(48) NOT NULL
    CHECK (domain IN (
      'platform', 'school', 'academics', 'users', 'students', 'staff',
      'results', 'finance', 'communications', 'operations', 'integrations',
      'audit', 'storage', 'privacy'
    )),
  description text NOT NULL,
  scope varchar(16) NOT NULL
    CHECK (scope IN ('platform', 'school', 'both')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 16. role_permissions (immutable mapping join table)
CREATE TABLE public.role_permissions (
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX idx_role_permissions_permission_id
  ON public.role_permissions (permission_id);

-- 17. platform_memberships
CREATE TABLE public.platform_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'deactivated')),
  granted_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_platform_memberships_profile_role
  ON public.platform_memberships (profile_id, role_id)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_platform_memberships_profile_status
  ON public.platform_memberships (profile_id, status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_platform_memberships_updated_at
  BEFORE UPDATE ON public.platform_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 18. school_memberships
CREATE TABLE public.school_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  campus_ids uuid[] NULL,
  is_default boolean NOT NULL DEFAULT false,
  status varchar(16) NOT NULL DEFAULT 'active'
    CHECK (status IN ('invited', 'active', 'suspended', 'deactivated')),
  activated_at timestamptz NULL,
  suspended_at timestamptz NULL,
  suspension_reason text NULL,
  invited_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_school_memberships_school_profile
  ON public.school_memberships (school_id, profile_id)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_school_memberships_profile_status
  ON public.school_memberships (profile_id, status)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_school_memberships_school_deleted
  ON public.school_memberships (school_id, deleted_at);

CREATE TRIGGER trg_school_memberships_updated_at
  BEFORE UPDATE ON public.school_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 19. invitations
CREATE TABLE public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  campus_id uuid NULL REFERENCES public.campuses(id) ON DELETE SET NULL,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  email text NOT NULL,
  phone_e164 varchar(20) NULL,
  token_hash text NOT NULL,
  invited_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz NULL,
  accepted_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_invitations_token_hash
  ON public.invitations (token_hash)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_invitations_pending_email
  ON public.invitations (school_id, lower(email))
  WHERE status = 'pending' AND deleted_at IS NULL;

CREATE INDEX idx_invitations_school_status
  ON public.invitations (school_id, status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_invitations_updated_at
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 20. audit_logs (immutable append-only — NO updated_at, NO deleted_at)
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  actor_id uuid NULL,
  actor_role varchar(64) NULL,
  event_category varchar(24) NOT NULL
    CHECK (event_category IN (
      'auth', 'rbac', 'tenant', 'admin', 'payment', 'notification', 'storage', 'privacy'
    )),
  action varchar(120) NOT NULL,
  resource_type varchar(64) NULL,
  resource_id uuid NULL,
  severity varchar(16) NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'critical')),
  request_id uuid NULL,
  ip_address inet NULL,
  user_agent text NULL,
  before_state jsonb NULL,
  after_state jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_school_created
  ON public.audit_logs (school_id, created_at DESC);

CREATE INDEX idx_audit_logs_actor_created
  ON public.audit_logs (actor_id, created_at DESC);

CREATE INDEX idx_audit_logs_category_created
  ON public.audit_logs (event_category, created_at DESC);

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- 21. idempotency_keys (TTL-managed request deduplication — no soft-delete)
CREATE TABLE public.idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  idempotency_key varchar(128) NOT NULL,
  request_method varchar(10) NOT NULL,
  request_path text NOT NULL,
  request_hash varchar(64) NOT NULL,
  response_status integer NULL,
  response_body jsonb NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_idempotency_keys_actor_school_key
  ON public.idempotency_keys (
    actor_id,
    COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid),
    idempotency_key
  );

CREATE INDEX idx_idempotency_keys_expires_at
  ON public.idempotency_keys (expires_at);
