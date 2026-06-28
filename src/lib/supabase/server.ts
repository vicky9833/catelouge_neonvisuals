// Server-side ANON Supabase client for PUBLIC reads (Req 4.9, 4.10).
//
// This client uses the public anon key, so it is bound by Row-Level Security:
// the only `products` rows it can read are those where `is_active = true`, and
// it has no write access (anon has no INSERT/UPDATE/DELETE policies). It carries
// no user session and does not read request cookies, which keeps Server
// Components and ISR pages (`export const revalidate = ...`) statically
// cacheable. See design: Architecture → Rendering and data-access strategy.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Create an anon (RLS-bound) Supabase client suitable for public reads in
 * Server Components and ISR-rendered pages. Sessions are disabled because
 * public reads are anonymous and must remain cache-friendly.
 *
 * @throws if the required public environment variables are missing.
 */
export function createServerAnonClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase public env vars: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required.",
    );
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
