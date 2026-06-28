-- Migration: 0002_products_rls
-- Enables Row-Level Security on the `products` table and defines public read access.
--
-- Implements:
--   - 4.9  Public (anon) read access granted ONLY to rows where is_active = TRUE.
--   - 4.10 Public (anon) write operations denied (no INSERT/UPDATE/DELETE policy = denied).
--   - 7.9  Non-admin writes rejected; admin writes occur via the service-role client,
--          which bypasses RLS entirely (no policy required for the service role).
--
-- Design reference: design.md → Data Models → Row-Level Security.
--
-- Notes on the security model:
--   * Supabase's `service_role` key bypasses RLS by design, so all admin/server-side
--     operations (create/update/delete) keep full access without any policy here.
--   * The `anon` role (the public, browser-bound client) is constrained to SELECTs of
--     active products only. Because no INSERT/UPDATE/DELETE policy exists for `anon`,
--     every public write is denied by default.
--
-- Idempotency: this migration is safe to re-run. RLS enabling is naturally idempotent,
-- and the policy is dropped (IF EXISTS) before being recreated.

-- Enable Row-Level Security on products. Once enabled, all access is denied unless a
-- policy explicitly permits it (the service-role key still bypasses RLS).
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- Req 4.9: anon visitors may SELECT only active products.
DROP POLICY IF EXISTS products_public_read ON products;
CREATE POLICY products_public_read ON products
  FOR SELECT
  TO anon
  USING (is_active = TRUE);

-- Req 4.10 / 7.9: no anon INSERT/UPDATE/DELETE policies are defined, so all public
-- write attempts are denied. Admin writes are performed with the service-role client,
-- which bypasses RLS and therefore needs no policy.
