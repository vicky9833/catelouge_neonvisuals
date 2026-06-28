// Admin route protection + 30-minute inactivity enforcement (Req 6.5, 6.9).
//
// This middleware is the first gate in front of the admin surface. It:
//   1. Matches `/admin/:path*` (page navigation) and mutating `/api/*` requests
//      (POST/PUT/PATCH/DELETE), EXCEPT the public `/api/auth` login/logout
//      endpoint and the `/admin` login page itself.
//   2. Verifies the httpOnly session cookie and enforces the 30-minute
//      inactivity window (Req 6.9). Each authenticated request slides the
//      window forward by re-issuing the cookie with a fresh `lastActivity`.
//   3. Redirects unauthenticated visitors of admin pages to the login page,
//      preserving the originally requested path via `?next=` (Req 6.5).
//      Unauthenticated mutating API calls receive a 401 JSON response.
//
// ── Why this file does NOT import `src/lib/auth.ts` ──────────────────────────
// `auth.ts` issues/verifies the session token with Node's `crypto` module
// (`node:crypto`), which is unavailable in the Edge middleware runtime. To keep
// the helper reusable on the server (the `/api/auth` route handler imports it
// directly) while still verifying sessions at the edge, this middleware
// re-implements signature verification/issuance with the Web Crypto API
// (`crypto.subtle`) against the EXACT SAME token scheme `auth.ts` produces:
//
//   token = base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload))
//
// so tokens issued by `auth.ts` verify here and vice-versa. The inactivity
// constant below mirrors `INACTIVITY_TIMEOUT_MS` in `auth.ts`.
import { NextResponse, type NextRequest } from "next/server";

/** Name of the httpOnly admin session cookie (shared with `/api/auth`). */
const ADMIN_SESSION_COOKIE = "nv_admin_session";

/** 30-minute inactivity window (mirrors `INACTIVITY_TIMEOUT_MS` in auth.ts). */
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

/** HTTP methods treated as mutating for `/api/*` protection. */
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Decoded session payload (same shape as `SessionPayload` in auth.ts). */
interface SessionPayload {
  adminId: string;
  email: string;
  issuedAt: number;
  lastActivity: number;
  nonce: string;
}

// ---------------------------------------------------------------------------
// base64url helpers (Edge-safe; no Node Buffer)
// ---------------------------------------------------------------------------

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  // Back the view with a concrete ArrayBuffer so the result is a
  // `Uint8Array<ArrayBuffer>` - assignable to `BufferSource` for
  // `crypto.subtle.verify` (avoids the SharedArrayBuffer typing mismatch).
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function stringToBase64Url(value: string): string {
  return bytesToBase64Url(encoder.encode(value));
}

// ---------------------------------------------------------------------------
// HMAC key + token verify/issue (Web Crypto, matches auth.ts scheme)
// ---------------------------------------------------------------------------

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length === 0) {
    throw new Error(
      "SESSION_SECRET is not configured. Set it before protecting admin routes.",
    );
  }
  return secret;
}

async function getHmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(getSessionSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/**
 * Verify the token signature and decode its payload. Returns `null` for any
 * malformed token, bad signature, or invalid payload shape. Does NOT apply the
 * inactivity rule - the caller does that explicitly.
 */
async function verifyToken(token: string): Promise<SessionPayload | null> {
  if (typeof token !== "string" || token.length === 0) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  let valid = false;
  try {
    const key = await getHmacKey();
    valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlToBytes(signature),
      encoder.encode(encodedPayload),
    );
  } catch {
    return null;
  }
  if (!valid) return null;

  try {
    const json = decoder.decode(base64UrlToBytes(encodedPayload));
    const payload = JSON.parse(json) as SessionPayload;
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
    return payload;
  } catch {
    return null;
  }
}

/** Re-sign a payload into a token (matches `auth.ts` issue/refresh output). */
async function issueToken(payload: SessionPayload): Promise<string> {
  const encodedPayload = stringToBase64Url(JSON.stringify(payload));
  const key = await getHmacKey();
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(encodedPayload),
  );
  const signature = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${encodedPayload}.${signature}`;
}

// ---------------------------------------------------------------------------
// Request classification + responses
// ---------------------------------------------------------------------------

/** Decide whether a request must be authenticated by this middleware. */
function requiresAuth(pathname: string, method: string): boolean {
  // The login page is the only `/admin` route that stays public.
  if (pathname === "/admin") return false;
  // All other admin pages/subroutes are protected (page navigation = GET too).
  if (pathname.startsWith("/admin/") || pathname === "/admin") return true;

  // `/api/auth` (login + logout) is always public; you cannot be authenticated
  // before logging in, and logout must work without a valid session.
  if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) {
    return false;
  }
  // Other `/api/*` routes are protected only for mutating methods (Req 6.5);
  // public GET reads pass through untouched.
  if (pathname.startsWith("/api/")) {
    return MUTATING_METHODS.has(method);
  }
  return false;
}

/** Cookie attributes shared by set/clear operations. */
function sessionCookieBase() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}

/** Build the unauthenticated response for the given request. */
function denyResponse(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");

  if (isApi) {
    const res = NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
    res.cookies.set(ADMIN_SESSION_COOKIE, "", {
      ...sessionCookieBase(),
      maxAge: 0,
    });
    return res;
  }

  // Admin page: redirect to the login page, preserving the requested path so
  // the user is returned there after a successful login (Req 6.5).
  const loginUrl = new URL("/admin", req.url);
  const requestedPath = pathname + req.nextUrl.search;
  loginUrl.searchParams.set("next", requestedPath);

  const res = NextResponse.redirect(loginUrl);
  res.cookies.set(ADMIN_SESSION_COOKIE, "", {
    ...sessionCookieBase(),
    maxAge: 0,
  });
  return res;
}

// ---------------------------------------------------------------------------
// Middleware entry point
// ---------------------------------------------------------------------------

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname } = req.nextUrl;

  if (!requiresAuth(pathname, req.method)) {
    return NextResponse.next();
  }

  const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) {
    return denyResponse(req);
  }

  const payload = await verifyToken(token);
  if (!payload) {
    return denyResponse(req);
  }

  // Enforce the 30-minute inactivity window (Req 6.9). A lapsed session must
  // not be silently revived - require re-authentication.
  const now = Date.now();
  if (now - payload.lastActivity >= INACTIVITY_TIMEOUT_MS) {
    return denyResponse(req);
  }

  // Session valid and active: slide the inactivity window forward by re-issuing
  // the cookie with an updated `lastActivity` (Req 6.9 sliding window).
  const refreshed = await issueToken({ ...payload, lastActivity: now });
  const res = NextResponse.next();
  res.cookies.set(ADMIN_SESSION_COOKIE, refreshed, {
    ...sessionCookieBase(),
    maxAge: Math.floor(INACTIVITY_TIMEOUT_MS / 1000),
  });
  return res;
}

export const config = {
  // Run on admin pages and all API routes; method/path nuances (mutating-only,
  // `/api/auth` exclusion, `/admin` login page exclusion) are handled in code.
  matcher: ["/admin/:path*", "/api/:path*"],
};
