-- 0001_extensions_and_helpers.sql
-- Extensions and shared trigger functions for MasterMade School360 (PostgreSQL 17)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Automatically maintains UTC updated_at on mutable tables.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

-- Enforces append-only immutability on public.audit_logs.
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is immutable'
    USING ERRCODE = '42501';
END;
$$;
