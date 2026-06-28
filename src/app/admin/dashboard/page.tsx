// Admin dashboard page (Req 7.1).
//
// Server component that gates access to the admin product manager:
//   • Re-verifies the admin session from the `nv_admin_session` cookie via
//     `verifySession`, enforcing the 30-minute inactivity rule (Req 6.9); an
//     absent/invalid/lapsed session redirects to the login page (Req 6.5).
//   • Loads ALL products including inactive ones through
//     `getAllProductsForAdmin` (service-role, bypasses RLS) (Req 7.1).
//   • Renders the `ProductManager` client component (table, toggles, price
//     editing, CSV import/export) and passes the admin email so the manager
//     can render a logout control that DELETEs `/api/auth` (Req 6.6).
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { ProductManager } from "@/components/admin/ProductManager";
import { verifySession } from "@/lib/auth";
import { getAllProductsForAdmin } from "@/lib/products";

// Admin pages are dynamic and must never be statically cached.
export const dynamic = "force-dynamic";

/** Cookie name shared with `/api/auth`, `/admin`, and `middleware.ts`. */
const ADMIN_SESSION_COOKIE = "nv_admin_session";

export const metadata: Metadata = {
  title: "Dashboard | Neon Visuals Catalog - Premium Corporate Gifting",
  // Admin pages must never be indexed.
  robots: { index: false, follow: false },
};

export default async function AdminDashboardPage() {
  // Verify the session server-side (defense in depth beyond middleware). A
  // missing, malformed, or lapsed session sends the user to the login page
  // with a `?next=` so they return here after authenticating (Req 6.5, 6.9).
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const session = token
    ? verifySession(token, { enforceInactivity: true })
    : null;

  if (!session) {
    redirect("/admin?next=/admin/dashboard");
  }

  // Load every product including inactive ones for the admin list (Req 7.1).
  const products = await getAllProductsForAdmin();

  return (
    <main className="min-h-screen bg-[#FAFAF8]">
      <ProductManager products={products} adminEmail={session.email} />
    </main>
  );
}
