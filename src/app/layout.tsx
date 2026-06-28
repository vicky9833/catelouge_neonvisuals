import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";

import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { pageTitle } from "@/lib/seo";
import "./globals.css";

// Body font (Req 13.5). Exposed as a CSS variable consumed by --font-sans.
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-plus-jakarta",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

// Numeric / price font (Req 13.6). Exposed as a CSS variable consumed by
// --font-numeric and the `.font-numeric` utility.
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-space-grotesk",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

// Req 10.1: page title template "{Page} | Neon Visuals Catalog - Premium
// Corporate Gifting". The template is derived from the shared `pageTitle`
// builder (src/lib/seo.ts) by substituting Next.js's "%s" page placeholder, so
// the per-page title and the layout template never drift apart.
export const metadata: Metadata = {
  title: {
    default: "Neon Visuals Catalog - Premium Corporate Gifting",
    template: pageTitle("%s"),
  },
  description:
    "Premium personalised corporate gifts across 11 collections. Indian pricing, bulk tiers, and WhatsApp enquiries.",
};

// ISR baseline (Req 11.3): the root layout does not itself opt into a fixed
// revalidation window - each public page declares its own `export const
// revalidate = 300` (5 minutes) so collection/product/home pages regenerate on
// the agreed cadence. Dynamic admin routes opt out separately.

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${spaceGrotesk.variable}`}
    >
      <body className="flex min-h-screen flex-col">
        {/* Fixed navy header (Req 12.4, 12.5). */}
        <Header />
        {/* pt-16 offsets the h-16 fixed header so content is never hidden. */}
        <main className="flex-1 pt-16">{children}</main>
        {/* Footer with contact details, collections, brand (Req 12.8). */}
        <Footer />
      </body>
    </html>
  );
}
