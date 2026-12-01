-- ==============================================================================
-- 0007_storage_buckets_and_policies.sql
-- Provisions 5 private Supabase Storage buckets matching BUCKET_UPLOAD_POLICIES
-- in packages/validation/src/storage.ts and tenant-isolated storage.objects RLS.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Upsert 5 Private Buckets (public = false)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'school-branding',
    'school-branding',
    false,
    2097152, -- 2 MB
    ARRAY['image/png', 'image/jpeg', 'image/webp']
  ),
  (
    'student-documents',
    'student-documents',
    false,
    10485760, -- 10 MB
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
  ),
  (
    'staff-documents',
    'staff-documents',
    false,
    10485760, -- 10 MB
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
  ),
  (
    'finance-receipts',
    'finance-receipts',
    false,
    5242880, -- 5 MB
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
  ),
  (
    'exports-reports',
    'exports-reports',
    false,
    26214400, -- 25 MB
    ARRAY[
      'application/pdf',
      'text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip'
    ]
  )
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ------------------------------------------------------------------------------
-- 2. Safe UUID & Object Path Validation Helpers
-- Prevents 22P02 cast exceptions and blocks traversal, backslashes, and SVG/SVGZ.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.app_try_parse_uuid(p_value text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_value IS NULL OR p_value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  RETURN p_value::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.app_is_valid_storage_object_path(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage, pg_temp
AS $$
  SELECT
    p_name IS NOT NULL
    AND char_length(p_name) BETWEEN 38 AND 512
    AND p_name !~ '^/'
    AND p_name !~ '/$'
    AND p_name !~ '//'
    AND p_name !~ '\\'
    AND p_name !~ '\.\.'
    AND p_name !~* '(^|/)(\.\.?)(/|$)'
    AND p_name !~* '(%2e|%2f|%5c|%00|%25|%3a)'
    AND p_name !~* '\.svgz?($|[/?#\s])'
    AND p_name !~ '[[:cntrl:][:space:]]'
    AND coalesce(array_length(storage.foldername(p_name), 1), 0) >= 1
    AND public.app_try_parse_uuid((storage.foldername(p_name))[1]) IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.app_try_parse_uuid(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_valid_storage_object_path(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_try_parse_uuid(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_is_valid_storage_object_path(text) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Ensure RLS is Enabled on storage.objects (safe on both Supabase & embedded-pg)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'storage'
      AND c.relname = 'objects'
      AND NOT c.relrowsecurity
  ) THEN
    EXECUTE 'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY';
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. storage.objects RLS Policies (idempotent via DROP POLICY IF EXISTS)
-- Every path MUST satisfy `{school_id}/...` where (storage.foldername(name))[1]
-- is a valid UUID matching an active school membership for auth.uid().
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS school360_storage_objects_select ON storage.objects;
DROP POLICY IF EXISTS school360_storage_objects_insert ON storage.objects;
DROP POLICY IF EXISTS school360_storage_objects_update ON storage.objects;
DROP POLICY IF EXISTS school360_storage_objects_delete ON storage.objects;

CREATE POLICY school360_storage_objects_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id IN (
      'school-branding',
      'student-documents',
      'staff-documents',
      'finance-receipts',
      'exports-reports'
    )
    AND public.app_is_valid_storage_object_path(name)
    AND public.app_is_school_member(
      public.app_try_parse_uuid((storage.foldername(name))[1])
    )
  );

CREATE POLICY school360_storage_objects_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN (
      'school-branding',
      'student-documents',
      'staff-documents',
      'finance-receipts',
      'exports-reports'
    )
    AND public.app_is_valid_storage_object_path(name)
    AND public.app_has_permission(
      public.app_try_parse_uuid((storage.foldername(name))[1]),
      'storage.signed_url.issue'
    )
  );

CREATE POLICY school360_storage_objects_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id IN (
      'school-branding',
      'student-documents',
      'staff-documents',
      'finance-receipts',
      'exports-reports'
    )
    AND public.app_is_valid_storage_object_path(name)
    AND public.app_has_permission(
      public.app_try_parse_uuid((storage.foldername(name))[1]),
      'storage.signed_url.issue'
    )
  )
  WITH CHECK (
    bucket_id IN (
      'school-branding',
      'student-documents',
      'staff-documents',
      'finance-receipts',
      'exports-reports'
    )
    AND public.app_is_valid_storage_object_path(name)
    AND public.app_has_permission(
      public.app_try_parse_uuid((storage.foldername(name))[1]),
      'storage.signed_url.issue'
    )
  );

CREATE POLICY school360_storage_objects_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id IN (
      'school-branding',
      'student-documents',
      'staff-documents',
      'finance-receipts',
      'exports-reports'
    )
    AND public.app_is_valid_storage_object_path(name)
    AND public.app_has_permission(
      public.app_try_parse_uuid((storage.foldername(name))[1]),
      'storage.signed_url.issue'
    )
    AND NOT public.app_is_school_role(
      public.app_try_parse_uuid((storage.foldername(name))[1]),
      ARRAY['parent_guardian', 'student']
    )
  );
