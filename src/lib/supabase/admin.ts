// SERVICE-ROLE Supabase client - SERVER ONLY (Req 4.10, 6.x, 7.9).
//
// ⚠️ SECURITY: This module reads SUPABASE_SERVICE_ROLE_KEY, which BYPASSES
// Row-Level Security and grants full read/write access to every table
// (including `catalog_admins`). It MUST NEVER be imported into client
// components or any code that ships to the browser. Use it only from server
// actions, route handlers, and other server-only modules.
//
// (Note: `import "server-only"` would enforce this at build time, but that
// package is not installed; this comment serves as the explicit guard.)
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Create a service-role Supabase client for admin operations (product writes,
 * auth lookups, storage management). Bypasses RLS - server-side use only.
 *
 * @throws if the required environment variables are missing.
 */
export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing Supabase admin env vars: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
