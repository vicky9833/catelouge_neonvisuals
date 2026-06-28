import { createAdminClient } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only admin login lockout tracking (Req 6.8).
 *
 * Implements per-email failed-login throttling backed by the
 * `admin_login_attempts` table so lockout state survives across serverless
 * (Vercel) function invocations. The table is reachable ONLY through the
 * service-role client (RLS denies anon/authenticated), so this module - and
 * the lockout state it manages - is never exposed to the browser.
 *
 * Behaviour (Req 6.8):
 *   - Failed attempts for the same email are counted within a rolling
 *     15-minute window anchored at `window_start`.
 *   - When the 5th failure lands inside that window, the email is locked:
 *     `locked_until = now + 15 minutes`, denying further attempts.
 *   - When the window elapses without a lock, the next failure starts a fresh
 *     window (the count resets).
 *   - A successful login clears all tracked state for the email.
 *
 * Design: Data Models → `admin_login_attempts`; Key Design Decision (a).
 *
 * SERVER ONLY: this module imports the service-role client (which bypasses RLS)
 * and must never be imported into client/browser bundles. The `server-only`
 * npm package is not installed in this project, so - matching the convention in
 * `src/lib/supabase/admin.ts` - this contract is enforced by discipline: only
 * import this from server actions, route handlers, and other server modules.
 */

// ---------------------------------------------------------------------------
// Tunable lockout policy constants (Req 6.8)
// ---------------------------------------------------------------------------

/** Number of failed attempts within the window that triggers a lock. */
export const MAX_FAILED_ATTEMPTS = 5;

/** Rolling window during which consecutive failures accumulate (15 minutes). */
export const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

/** Duration an email stays locked once the threshold is reached (15 minutes). */
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

const TABLE = "admin_login_attempts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Shape of a row in the `admin_login_attempts` table. */
interface AttemptRow {
  email: string;
  attempt_count: number;
  window_start: string; // ISO timestamptz
  locked_until: string | null; // ISO timestamptz
}

/** Resolved lockout state for an email at a point in time. */
export interface LockoutState {
  /** `true` when the email is currently locked and attempts must be denied. */
  locked: boolean;
  /** When the current lock expires, or `null` when not locked. */
  lockedUntil: Date | null;
  /** Number of failed attempts counted in the current window. */
  attemptCount: number;
}

/** Optional injectables for testing (clock + client). */
export interface LockoutOptions {
  /** Current time in epoch ms (defaults to `Date.now()`). */
  now?: number;
  /** Service-role client (defaults to a freshly created admin client). */
  client?: SupabaseClient;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Normalise an email into a stable lockout key. Emails are matched
 * case-insensitively and trimmed so the same admin always maps to one row.
 */
function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function getClient(options: LockoutOptions): SupabaseClient {
  return options.client ?? createAdminClient();
}

/** Fetch the current attempt row for an email, or `null` when none exists. */
async function fetchRow(
  client: SupabaseClient,
  email: string,
): Promise<AttemptRow | null> {
  const { data, error } = await client
    .from(TABLE)
    .select("email, attempt_count, window_start, locked_until")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read login attempts: ${error.message}`);
  }
  return (data as AttemptRow | null) ?? null;
}

/** Derive a {@link LockoutState} from a row (or absence of one) at time `now`. */
function stateFromRow(row: AttemptRow | null, now: number): LockoutState {
  if (!row) {
    return { locked: false, lockedUntil: null, attemptCount: 0 };
  }
  const lockedUntilMs = row.locked_until
    ? new Date(row.locked_until).getTime()
    : null;
  const locked = lockedUntilMs !== null && lockedUntilMs > now;
  return {
    locked,
    lockedUntil: lockedUntilMs !== null ? new Date(lockedUntilMs) : null,
    attemptCount: row.attempt_count,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Determine whether an email is currently locked (Req 6.8).
 *
 * An email is locked when its `locked_until` timestamp is in the future
 * relative to `now`. Read-only - never mutates attempt state.
 *
 * @param email - The admin email being checked.
 * @param options - Optional `now` and `client` (for testing).
 * @returns `true` when further login attempts must be denied.
 */
export async function isEmailLocked(
  email: string,
  options: LockoutOptions = {},
): Promise<boolean> {
  const state = await getLockoutState(email, options);
  return state.locked;
}

/**
 * Resolve the full lockout state for an email without mutating it.
 *
 * @param email - The admin email being checked.
 * @param options - Optional `now` and `client` (for testing).
 * @returns The current {@link LockoutState}.
 */
export async function getLockoutState(
  email: string,
  options: LockoutOptions = {},
): Promise<LockoutState> {
  const now = options.now ?? Date.now();
  const client = getClient(options);
  const row = await fetchRow(client, normaliseEmail(email));
  return stateFromRow(row, now);
}

/**
 * Record a failed login attempt for an email and apply the lockout policy
 * (Req 6.8).
 *
 * Rules applied against the existing row (if any):
 *   - No row, or the rolling 15-minute window has elapsed → start a fresh
 *     window with `attempt_count = 1` and no lock.
 *   - Within the window → increment `attempt_count`; when it reaches
 *     {@link MAX_FAILED_ATTEMPTS}, set `locked_until = now + 15 minutes`.
 *   - Already locked → leave the existing lock window in place (the lock is not
 *     extended by attempts made while locked).
 *
 * Persisted via upsert keyed by `email` (the table's primary key).
 *
 * @param email - The admin email that failed to authenticate.
 * @param options - Optional `now` and `client` (for testing).
 * @returns The resulting {@link LockoutState} after recording the failure.
 */
export async function recordFailedAttempt(
  email: string,
  options: LockoutOptions = {},
): Promise<LockoutState> {
  const now = options.now ?? Date.now();
  const client = getClient(options);
  const key = normaliseEmail(email);

  const row = await fetchRow(client, key);

  // If the email is already locked, do not mutate the window - simply report
  // the existing lock. This keeps a lock at a fixed 15-minute duration rather
  // than sliding it forward on every blocked attempt.
  if (row && row.locked_until && new Date(row.locked_until).getTime() > now) {
    return stateFromRow(row, now);
  }

  const windowStartMs = row ? new Date(row.window_start).getTime() : now;
  const windowElapsed = !row || now - windowStartMs >= ATTEMPT_WINDOW_MS;

  let nextCount: number;
  let nextWindowStartMs: number;

  if (windowElapsed) {
    // Begin a fresh rolling window.
    nextCount = 1;
    nextWindowStartMs = now;
  } else {
    nextCount = row!.attempt_count + 1;
    nextWindowStartMs = windowStartMs;
  }

  const reachedThreshold = nextCount >= MAX_FAILED_ATTEMPTS;
  const lockedUntilMs = reachedThreshold ? now + LOCKOUT_DURATION_MS : null;

  const upsertRow: AttemptRow = {
    email: key,
    attempt_count: nextCount,
    window_start: new Date(nextWindowStartMs).toISOString(),
    locked_until: lockedUntilMs !== null ? new Date(lockedUntilMs).toISOString() : null,
  };

  const { error } = await client
    .from(TABLE)
    .upsert(upsertRow, { onConflict: "email" });

  if (error) {
    throw new Error(`Failed to record login attempt: ${error.message}`);
  }

  return {
    locked: lockedUntilMs !== null && lockedUntilMs > now,
    lockedUntil: lockedUntilMs !== null ? new Date(lockedUntilMs) : null,
    attemptCount: nextCount,
  };
}

/**
 * Clear all failed-attempt and lockout state for an email (Req 6.8).
 *
 * Called after a successful login so the next session starts clean. Removing
 * the row resets both the attempt count and any window/lock.
 *
 * @param email - The admin email that successfully authenticated.
 * @param options - Optional `client` (for testing).
 */
export async function clearLoginAttempts(
  email: string,
  options: LockoutOptions = {},
): Promise<void> {
  const client = getClient(options);
  const { error } = await client
    .from(TABLE)
    .delete()
    .eq("email", normaliseEmail(email));

  if (error) {
    throw new Error(`Failed to clear login attempts: ${error.message}`);
  }
}
