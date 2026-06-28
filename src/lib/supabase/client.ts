// Browser ANON Supabase client (Req 4.9, 4.10).
//
// Uses the public anon key and is therefore RLS-bound (active products only,
// no writes). Intended for the rare client-component case that needs direct
// Supabase access; most reads happen server-side via `server.ts`.
import { createBrowserClient } from "@supabase/ssr";
import { type SupabaseClient } from "@supabase/supabase-js";

/**
 * Create a browser (anon, RLS-bound) Supabase client for use inside client
 * components.
 *
 * @throws if the required public environment variables are missing.
 */
export function createBrowserSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase public env vars: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required.",
    );
  }

  return createBrowserClient(url, anonKey);
}
