-- Migration: 0003_admins
-- Creates the admin credential store and the login-attempt/lockout tracking table.
--
-- Implements:
--   - 6.2  catalog_admins stores passwords ONLY as a bcrypt hash (no plaintext column).
--   - 6.8  admin_login_attempts persists per-email failure counts and lockout state so
--          lockout survives across serverless function invocations (5 failures / 15-min
--          window → locked for 15 minutes).
--
-- Both tables enable Row-Level Security with NO anon/authenticated policies, meaning the
-- only access path is the server-side service-role client (which bypasses RLS). This keeps
-- admin emails, bcrypt hashes, and lockout state entirely out of public reach.
--
-- Design reference: design.md → Data Models → `catalog_admins`, `admin_login_attempts`.
--
-- Idempotency: safe to re-run — tables use CREATE TABLE IF NOT EXISTS and RLS enabling
-- is naturally idempotent.

-- gen_random_uuid() lives in the pgcrypto extension (already created in 0001, repeated
-- here so this migration is self-contained and order-tolerant).
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Admin credential store. password_hash holds a bcrypt hash ONLY (Req 6.2); plaintext
-- passwords are never stored.
CREATE TABLE IF NOT EXISTS catalog_admins (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,            -- bcrypt hash only (Req 6.2)
  name          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-email failed-login tracking for lockout (Req 6.8). Keyed by email so each admin
-- email has exactly one lockout record. window_start anchors the rolling 15-minute
-- window; locked_until (when set) marks the time the lock expires.
CREATE TABLE IF NOT EXISTS admin_login_attempts (
  email         TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  window_start  TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until  TIMESTAMPTZ
);

-- Enable RLS on both tables. With NO policies defined for anon/authenticated, every
-- request from those roles is denied. Only the service-role client (server-side) can
-- read or write these tables, since it bypasses RLS.
ALTER TABLE catalog_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_login_attempts ENABLE ROW LEVEL SECURITY;
