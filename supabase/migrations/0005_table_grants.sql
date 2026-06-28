-- Migration: 0005_table_grants
-- Grants table-level privileges to the Supabase roles. Migrations 0001–0003
-- created the tables and enabled RLS with policies, but the public tables were
-- left without the base DML grants (the roles only had REFERENCES, TRIGGER,
-- TRUNCATE). As a result every request failed with "permission denied for
-- table products" (SQLSTATE 42501) — even from the service-role client, which
-- bypasses RLS but still requires the underlying table GRANT.
--
-- Security model (unchanged from design):
--   * service_role        -> full DML on all tables (bypasses RLS; server-side only).
--   * anon / authenticated -> SELECT on products only; RLS (0002) still restricts
--                             reads to rows where is_active = TRUE. No grants on the
--                             admin tables, so those stay reachable only via the
--                             service-role client.
--
-- Idempotent: GRANT is naturally safe to re-run.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO service_role;
GRANT SELECT ON public.products TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.catalog_admins TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_login_attempts TO service_role;
