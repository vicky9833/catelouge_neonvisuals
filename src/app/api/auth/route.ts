// Admin authentication route handler (Req 6.1, 6.4, 6.6, 6.7, 6.8).
//
//   POST   /api/auth   → log in: validate fields, check lockout, verify bcrypt
//                        credentials, set the httpOnly session cookie.
//   DELETE /api/auth   → log out: clear the session cookie (Req 6.6).
//
// This handler runs on the Node.js runtime so it can reuse the server-only
// helpers directly:
//   • `src/lib/auth.ts`          - bcrypt verification + signed session tokens.
//   • `src/lib/auth-lockout.ts`  - per-email failed-attempt lockout (Req 6.8).
//   • `src/lib/supabase/admin.ts`- service-role client for `catalog_admins`.
//
// Defense in depth: middleware also gates admin routes, but credential checks
// and lockout enforcement live here against the service-role client so the
// `catalog_admins` table is never reachable from the browser.
import { NextResponse, type NextRequest } from "next/server";

import { issueSession, verifyPassword, INACTIVITY_TIMEOUT_MS } from "@/lib/auth";
import {
  clearLoginAttempts,
  getLockoutState,
  recordFailedAttempt,
} from "@/lib/auth-lockout";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Name of the httpOnly admin session cookie (shared with `middleware.ts`). */
const ADMIN_SESSION_COOKIE = "nv_admin_session";

/** Generic, field-agnostic authentication error message (Req 6.4). */
const GENERIC_AUTH_ERROR = "The email or password is incorrect.";

interface AdminRow {
  id: string;
  email: string;
  password_hash: string;
}

/** Attributes for the session cookie (Req 6.1: httpOnly, Secure, SameSite=Lax). */
function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.floor(INACTIVITY_TIMEOUT_MS / 1000),
  };
}

/** Read `email`/`password` from a JSON or form-encoded request body. */
async function readCredentials(
  req: NextRequest,
): Promise<{ email: string; password: string }> {
  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return {
      email: typeof body.email === "string" ? body.email : "",
      password: typeof body.password === "string" ? body.password : "",
    };
  }

  // Fallback: HTML form submission (application/x-www-form-urlencoded).
  const form = await req.formData().catch(() => null);
  return {
    email: typeof form?.get("email") === "string" ? String(form.get("email")) : "",
    password:
      typeof form?.get("password") === "string"
        ? String(form.get("password"))
        : "",
  };
}

// ---------------------------------------------------------------------------
// POST /api/auth - login
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest): Promise<NextResponse> {
  const { email, password } = await readCredentials(req);
  const trimmedEmail = email.trim();

  // Req 6.7: reject empty email/password with a validation error that names the
  // missing field. (This is distinct from the generic auth error in Req 6.4.)
  if (trimmedEmail.length === 0) {
    return NextResponse.json(
      { error: "Email is required.", field: "email" },
      { status: 400 },
    );
  }
  if (password.length === 0) {
    return NextResponse.json(
      { error: "Password is required.", field: "password" },
      { status: 400 },
    );
  }

  const normalisedEmail = trimmedEmail.toLowerCase();

  try {
    // Req 6.8: deny while the email is locked out.
    const lockBefore = await getLockoutState(normalisedEmail);
    if (lockBefore.locked) {
      return lockedResponse(lockBefore.lockedUntil);
    }

    // Look up the admin via the service-role client (server-only).
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("catalog_admins")
      .select("id, email, password_hash")
      .eq("email", normalisedEmail)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: "Unable to process the login request. Please try again." },
        { status: 500 },
      );
    }

    const admin = (data as AdminRow | null) ?? null;

    // Verify the password. When the admin is absent we still run a bcrypt
    // comparison against a dummy hash to avoid leaking which emails exist via
    // response timing, then fall through to the same generic failure path.
    const DUMMY_HASH =
      "$2a$12$0000000000000000000000000000000000000000000000000000";
    const passwordMatches = admin
      ? await verifyPassword(password, admin.password_hash)
      : (await verifyPassword(password, DUMMY_HASH), false);

    if (!admin || !passwordMatches) {
      // Req 6.8: count the failure; it may trip the lock on the 5th attempt.
      const lockAfter = await recordFailedAttempt(normalisedEmail);
      if (lockAfter.locked) {
        return lockedResponse(lockAfter.lockedUntil);
      }
      // Req 6.4: generic error that does not reveal which field was wrong.
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
    }

    // Success (Req 6.1): clear failed-attempt state and establish the session.
    await clearLoginAttempts(normalisedEmail);
    const token = issueSession({ id: admin.id, email: admin.email });

    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch {
    return NextResponse.json(
      { error: "Unable to process the login request. Please try again." },
      { status: 500 },
    );
  }
}

/** Build the "temporarily locked" response (Req 6.8). */
function lockedResponse(lockedUntil: Date | null): NextResponse {
  const minutes = lockedUntil
    ? Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60000))
    : 15;
  return NextResponse.json(
    {
      error: `This account is temporarily locked due to repeated failed login attempts. Try again in about ${minutes} minute${
        minutes === 1 ? "" : "s"
      }.`,
      locked: true,
      lockedUntil: lockedUntil ? lockedUntil.toISOString() : null,
    },
    { status: 429 },
  );
}

// ---------------------------------------------------------------------------
// DELETE /api/auth - logout (Req 6.6)
// ---------------------------------------------------------------------------

export async function DELETE(): Promise<NextResponse> {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
