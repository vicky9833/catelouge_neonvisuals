// Admin login page (Req 6.4, 6.5, 6.7, 6.8).
//
// This is the only public `/admin` route (middleware lets it through). It hosts
// the `AdminLogin` client form. Middleware redirects unauthenticated visitors
// here with a `?next=` param naming the originally requested admin path; we
// read it server-side and hand it to the form so a successful login returns the
// user to where they were headed (Req 6.5).
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AdminLogin } from "@/components/admin/AdminLogin";
import { verifySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Cookie name shared with `/api/auth` and `middleware.ts`. */
const ADMIN_SESSION_COOKIE = "nv_admin_session";

export const metadata: Metadata = {
  title: "Admin Sign In | Neon Visuals Catalog - Premium Corporate Gifting",
  // Admin pages must never be indexed.
  robots: { index: false, follow: false },
};

interface AdminLoginPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function AdminLoginPage({
  searchParams,
}: AdminLoginPageProps) {
  const params = await searchParams;
  const nextParam = params.next;
  const next = Array.isArray(nextParam) ? nextParam[0] : nextParam;

  // If the visitor already has a valid, active session, skip the login form
  // and send them straight to the dashboard (or the originally requested path
  // when middleware appended one). Enforce the 30-minute inactivity rule so a
  // lapsed cookie still shows the login form (Req 6.9).
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (token && verifySession(token, { enforceInactivity: true })) {
    const destination =
      typeof next === "string" &&
      next.startsWith("/admin") &&
      !next.startsWith("//")
        ? next
        : "/admin/dashboard";
    redirect(destination);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F0E8] px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border border-[#EDE9E3] bg-[#FAFAF8] p-8 shadow-sm">
        <div className="mb-6 text-center">
          <p className="font-(--font-space-grotesk) text-2xl tracking-tight text-[#1A1A2E]">
            Neon Visuals
          </p>
          <h1 className="mt-2 text-sm font-medium uppercase tracking-wide text-[#C4A35A]">
            Catalog Admin
          </h1>
        </div>

        <AdminLogin next={next} />
      </div>
    </main>
  );
}
