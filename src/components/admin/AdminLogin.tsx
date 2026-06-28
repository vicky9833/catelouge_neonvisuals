"use client";

// AdminLogin - client login form (Req 6.4, 6.7, 6.8).
//
// Behaviour:
//   • Posts credentials to `POST /api/auth` as JSON.
//   • Performs empty-field validation before any request (Req 6.7) and also
//     surfaces the server's validation error if it slips through.
//   • Preserves the submitted email value on any failure (Req 6.4) - the email
//     lives in component state and is never cleared on error.
//   • Renders the server's generic auth error (Req 6.4) and the temporary
//     lockout message (Req 6.8) inline.
//   • On success, navigates to the originally requested admin path supplied by
//     middleware via the `next` prop (defaults to the dashboard), guarded
//     against open redirects.
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface AdminLoginProps {
  /**
   * Path to redirect to after a successful login (from the `?next=` param that
   * middleware appends when redirecting an unauthenticated user). Only internal
   * `/admin` paths are honoured; anything else falls back to the dashboard.
   */
  next?: string;
}

const DEFAULT_REDIRECT = "/admin/dashboard";

/** Allow only internal admin paths as a redirect target (anti open-redirect). */
function safeRedirect(next: string | undefined): string {
  if (
    typeof next === "string" &&
    next.startsWith("/admin") &&
    !next.startsWith("//")
  ) {
    return next;
  }
  return DEFAULT_REDIRECT;
}

export function AdminLogin({ next }: AdminLoginProps) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    // Req 6.7: client-side empty-field validation before any network call. The
    // email value is retained in state regardless of outcome (Req 6.4).
    if (email.trim().length === 0) {
      setError("Email is required.");
      return;
    }
    if (password.length === 0) {
      setError("Password is required.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (res.ok) {
        // Successful login - go to the requested admin path (or the dashboard).
        window.location.assign(safeRedirect(next));
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      // Clear the password on failure but keep the email (Req 6.4).
      setPassword("");
      setError(data.error ?? "Unable to sign in. Please try again.");
    } catch {
      setPassword("");
      setError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label
          htmlFor="admin-email"
          className="text-sm font-medium text-body"
        >
          Email
        </label>
        <Input
          id="admin-email"
          name="email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? true : undefined}
          disabled={submitting}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="admin-password"
          className="text-sm font-medium text-body"
        >
          Password
        </label>
        <Input
          id="admin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
          disabled={submitting}
        />
      </div>

      {error && (
        <p
          role="alert"
          aria-live="polite"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <Button
        type="submit"
        disabled={submitting}
        className="bg-[#1A1A2E] text-white hover:bg-[#1A1A2E]/90"
      >
        {submitting ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

export default AdminLogin;
