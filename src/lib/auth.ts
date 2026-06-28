import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";

/**
 * Server-only admin authentication helpers.
 *
 * This module MUST NOT be imported into client/browser bundles: it reads the
 * server-only `SESSION_SECRET` and uses Node's `crypto` module. It deals only
 * with bcrypt credential verification and signed, opaque session tokens. The
 * actual cookie setting and middleware enforcement live in later tasks
 * (15.4 / 15.5); everything here is a pure/server-side helper.
 *
 * Design: Key Design Decisions (a) - custom `catalog_admins` bcrypt store with
 * a Next.js–managed httpOnly, Secure, SameSite=Lax session cookie carrying an
 * opaque, server-verifiable token. The service-role key is never referenced or
 * exposed here.
 *
 * Validates: Requirements 6.1, 6.2, 6.3 (Correctness Property 20).
 */

// ---------------------------------------------------------------------------
// Password hashing / verification (Req 6.2, 6.3; Property 20)
// ---------------------------------------------------------------------------

/** Cost factor for bcrypt hashing. */
const BCRYPT_ROUNDS = 12;

/**
 * Hash a plaintext password with bcrypt. Used when seeding `catalog_admins`
 * rows; plaintext passwords are never stored (Req 6.2).
 *
 * @param plain - The plaintext password to hash.
 * @returns A bcrypt hash string safe to persist in `catalog_admins.password_hash`.
 */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

/**
 * Verify a plaintext password against a stored bcrypt hash (Req 6.3).
 *
 * Returns `true` only when the password matches the hash. Any malformed or
 * empty hash, or a mismatching password, yields `false` (never throws).
 *
 * @param plain - The submitted plaintext password.
 * @param hash - The stored bcrypt hash to compare against.
 * @returns `true` if the password matches, otherwise `false`.
 */
export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<boolean> {
  if (typeof plain !== "string" || typeof hash !== "string" || hash.length === 0) {
    return false;
  }
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    // A malformed hash makes bcrypt throw; treat as a non-match.
    return false;
  }
}

// ---------------------------------------------------------------------------
// Signed, opaque session tokens (Req 6.1, 6.9; Design Key Decision (a))
// ---------------------------------------------------------------------------

/** Inactivity window after which a session must be re-authenticated (Req 6.9). */
export const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

/** Identity of an authenticated admin, as stored in the session token. */
export interface AdminIdentity {
  id: string;
  email: string;
}

/** Decoded contents of a verified session token. */
export interface SessionPayload {
  /** `catalog_admins.id` of the authenticated admin. */
  adminId: string;
  /** `catalog_admins.email` of the authenticated admin. */
  email: string;
  /** Epoch milliseconds when the session was first issued. */
  issuedAt: number;
  /** Epoch milliseconds of the most recent activity (for the inactivity rule). */
  lastActivity: number;
  /** Random per-session nonce making each issued token opaque/unique. */
  nonce: string;
}

/**
 * Read the server-only session signing secret.
 *
 * Throws when `SESSION_SECRET` is absent so misconfiguration fails loudly on
 * the server rather than silently issuing forgeable tokens.
 */
function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length === 0) {
    throw new Error(
      "SESSION_SECRET is not configured. Set it in the server environment " +
        "before issuing or verifying admin sessions.",
    );
  }
  return secret;
}

/** Encode a UTF-8 string as URL-safe base64 (no padding). */
function base64UrlEncode(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Decode a URL-safe base64 string back to UTF-8. */
function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

/** Compute the URL-safe base64 HMAC-SHA256 signature of `data`. */
function sign(data: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(data)
    .digest("base64url");
}

/** Constant-time comparison of two signatures. */
function signaturesEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Issue a signed, opaque session token for an authenticated admin (Req 6.1).
 *
 * The token is `base64url(payloadJson).base64url(hmac)` - server-verifiable and
 * tamper-evident via HMAC-SHA256 over a server-only secret. It is suitable for
 * storage in an httpOnly, Secure, SameSite=Lax cookie (set by task 15.4).
 *
 * @param identity - The admin's id and email.
 * @param now - Current time in epoch ms (injectable for testing).
 * @returns The encoded session token string.
 */
export function issueSession(
  identity: AdminIdentity,
  now: number = Date.now(),
): string {
  const payload: SessionPayload = {
    adminId: identity.id,
    email: identity.email,
    issuedAt: now,
    lastActivity: now,
    nonce: randomBytes(16).toString("base64url"),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = sign(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

/**
 * Verify a session token's signature and decode its payload.
 *
 * Returns the decoded {@link SessionPayload} when the token is well-formed and
 * the HMAC signature matches; returns `null` for any malformed token, bad
 * signature, or invalid payload shape. This does NOT apply the inactivity rule
 * - use {@link isSessionActive} (or pass `enforceInactivity`) for that.
 *
 * @param token - The session token to verify.
 * @param options - Optional `now` and `enforceInactivity` to also reject
 *   sessions idle beyond {@link INACTIVITY_TIMEOUT_MS} (Req 6.9).
 * @returns The decoded payload, or `null` when invalid/expired.
 */
export function verifySession(
  token: string,
  options: { now?: number; enforceInactivity?: boolean } = {},
): SessionPayload | null {
  if (typeof token !== "string" || token.length === 0) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) {
    return null;
  }

  const expected = sign(encodedPayload);
  if (!signaturesEqual(signature, expected)) {
    return null;
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;
  } catch {
    return null;
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof payload.adminId !== "string" ||
    typeof payload.email !== "string" ||
    typeof payload.issuedAt !== "number" ||
    typeof payload.lastActivity !== "number" ||
    typeof payload.nonce !== "string"
  ) {
    return null;
  }

  if (options.enforceInactivity) {
    const now = options.now ?? Date.now();
    if (!isSessionActive(payload, now)) {
      return null;
    }
  }

  return payload;
}

/**
 * Read the most recent activity timestamp from a session payload (Req 6.9).
 *
 * @param payload - A verified session payload.
 * @returns Epoch milliseconds of the last recorded activity.
 */
export function getLastActivity(payload: SessionPayload): number {
  return payload.lastActivity;
}

/**
 * Determine whether a session is still active under the 30-minute inactivity
 * rule (Req 6.9): active iff the elapsed time since `lastActivity` is within
 * {@link INACTIVITY_TIMEOUT_MS}.
 *
 * @param payload - A verified session payload.
 * @param now - Current time in epoch ms (injectable for testing).
 * @returns `true` when the session is still within the inactivity window.
 */
export function isSessionActive(
  payload: SessionPayload,
  now: number = Date.now(),
): boolean {
  return now - payload.lastActivity < INACTIVITY_TIMEOUT_MS;
}

/**
 * Refresh a session's `lastActivity` to "now" and re-issue a signed token,
 * preserving identity, original `issuedAt`, and nonce (Req 6.9 sliding window).
 *
 * Returns `null` when the input token is invalid, or when the session has
 * already lapsed under the inactivity rule (a lapsed session must not be
 * silently revived - re-authentication is required).
 *
 * @param token - The current session token.
 * @param now - Current time in epoch ms (injectable for testing).
 * @returns A new token with updated `lastActivity`, or `null`.
 */
export function refreshSession(
  token: string,
  now: number = Date.now(),
): string | null {
  const payload = verifySession(token, { now, enforceInactivity: true });
  if (!payload) {
    return null;
  }

  const refreshed: SessionPayload = { ...payload, lastActivity: now };
  const encodedPayload = base64UrlEncode(JSON.stringify(refreshed));
  const signature = sign(encodedPayload);
  return `${encodedPayload}.${signature}`;
}
