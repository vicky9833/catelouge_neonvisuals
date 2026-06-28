// Homepage (Req 1) - Server Component rendered with ISR (Req 11.3).
//
// Catalogue homepage sections in order: (1) Hero, (2) Browse by Collection,
// (3) Bulk Enquiry CTA, (4) Why Teams Choose Us, and the global Footer
// (rendered via the layout - not duplicated here). This is a pricing
// companion catalogue to the main studio site at neonvisuals.in.
//
// SEO (Req 10.1, 10.8, 10.9): the page title flows through the layout template
// and the homepage exposes exactly one (default) Open Graph image.
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Building2,
  Clock,
  GraduationCap,
  Heart,
  MessageCircle,
  Rocket,
  Sparkles,
  Users,
} from "lucide-react";

import { CollectionCard } from "@/components/catalog/CollectionCard";
import { EnquiryButton } from "@/components/catalog/EnquiryButton";
import { Button } from "@/components/ui/button";
import { getCollectionByCode } from "@/lib/collections";
import { getCollectionSummaries } from "@/lib/products";
import { ogImageFor, pageTitle, siteBaseUrl } from "@/lib/seo";

// ISR: regenerate the homepage at most every 5 minutes (Req 11.3).
export const revalidate = 300;

// Req 10.1 / 10.9: homepage title via the shared template and exactly one
// (default) Open Graph image.
export const metadata: Metadata = {
  title: "Home",
  description:
    "Personalised gifting and recognition for corporates, startups, educational institutions, and communities. 120+ products across 11 collections, with single-unit and bulk pricing in Indian rupees.",
  alternates: { canonical: siteBaseUrl() + "/" },
  openGraph: {
    title: pageTitle("Home"),
    description:
      "Personalised gifting and recognition for corporates, startups, educational institutions, and communities. 120+ products across 11 collections, with single-unit and bulk pricing.",
    url: siteBaseUrl() + "/",
    images: [{ url: ogImageFor() }],
    type: "website",
  },
};

/** The three reasons teams choose Neon Visuals. */
const VALUE_PROPS = [
  {
    icon: Clock,
    title: "SAVE HR & ADMIN TIME",
    body: "End-to-end gifting and recognition solutions - sourced, branded, personalized, and delivered. Your team never has to follow up on a single order.",
  },
  {
    icon: Heart,
    title: "STRENGTHEN CULTURE",
    body: "Create meaningful moments that foster belonging, appreciation, and pride across every team and milestone.",
  },
  {
    icon: Award,
    title: "LEAVE LASTING IMPACT",
    body: "Curated gifting experiences that people remember long after the occasion has passed.",
  },
] as const;

/** The audiences Neon Visuals serves, shown under "TRUSTED ACROSS". */
const TRUSTED_ACROSS = [
  { icon: Building2, label: "Corporates" },
  { icon: Rocket, label: "Startups" },
  { icon: GraduationCap, label: "Educational Institutions" },
  { icon: Users, label: "Events & Communities" },
] as const;

export default async function HomePage() {
  // Per-collection summaries (count + lowest active price) for the grid.
  const summaries = await getCollectionSummaries();

  return (
    <div className="flex flex-col">
      {/* ============================================================ 1. Hero */}
      <section className="w-full bg-navy px-4 py-20 text-warm-white sm:px-6 lg:px-8 lg:py-28">
        <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-sm font-medium text-gold">
            <Sparkles className="size-4" aria-hidden="true" />
            Employee Experience Studio · Bangalore
          </span>

          <h1 className="text-4xl font-bold leading-tight text-white md:text-5xl lg:text-6xl">
            Gifts &amp; Recognition, Crafted for{" "}
            <span className="text-gold">Every Team</span>
          </h1>

          <p className="mt-6 max-w-2xl text-lg text-[#94A3B8]">
            Personalised gifting and recognition for corporates, startups,
            educational institutions, and communities. 120+ products across 11
            collections, with single-unit and bulk pricing.
          </p>

          <p className="mt-7 font-serif text-xl italic text-gold md:text-2xl">
            Crafted with Intention. Remembered with Pride.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="bg-gold font-semibold text-navy hover:bg-[#b08f47]"
            >
              <Link href="/products">
                Browse Catalog
                <ArrowRight className="ml-1 size-4" aria-hidden="true" />
              </Link>
            </Button>
            <EnquiryButton
              variant="general"
              className="bg-transparent text-warm-white ring-1 ring-warm-white/30 hover:bg-white/10"
            >
              <MessageCircle className="mr-1 size-4" aria-hidden="true" />
              WhatsApp Us
            </EnquiryButton>
          </div>

          <p className="mt-6 text-sm text-[#94A3B8]">
            Looking for the full studio? Visit{" "}
            <a
              href="https://neonvisuals.in"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-gold underline-offset-4 hover:underline"
            >
              neonvisuals.in
            </a>
          </p>

          <p className="mt-5 font-numeric text-sm text-gold">
            ₹199 - ₹14,999 · MOQ as low as 1 unit
          </p>
        </div>
      </section>

      {/* ============================================== 2. Browse by Collection */}
      <section id="collections" className="w-full bg-cream px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-navy md:text-3xl">
              Browse by Collection
            </h2>
            <p className="mt-1 text-body/70">
              From welcome kits to leadership recognition - find the right gift
              for every moment.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
            {summaries.map((summary) => {
              const collection = getCollectionByCode(summary.code);
              if (!collection) {
                return null;
              }
              return (
                <CollectionCard
                  key={summary.code}
                  collection={collection}
                  productCount={summary.productCount}
                  lowestPrice={summary.lowestPrice}
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* ============================================== 3. Bulk Enquiry CTA */}
      <section className="w-full bg-gold px-4 py-14 text-navy sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-6 text-center md:flex-row md:justify-between md:text-left">
          <div>
            <h2 className="text-2xl font-bold md:text-3xl">
              Ordering for your team? Get volume pricing.
            </h2>
            <p className="mt-1 max-w-2xl text-navy/80">
              Tell us your quantities and timelines and we&apos;ll tailor a bulk
              quote - with personalisation and delivery handled for you.
            </p>
          </div>
          <EnquiryButton
            variant="general"
            className="shrink-0 bg-navy font-semibold text-warm-white hover:bg-navy/90"
          >
            Get Bulk Quote on WhatsApp
            <ArrowRight className="ml-1 size-4" aria-hidden="true" />
          </EnquiryButton>
        </div>
      </section>

      {/* ============================================ 4. Why Teams Choose Us */}
      <section className="w-full bg-warm-white px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-12 text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.25em] text-gold">
              Why Teams Choose Us
            </p>
            <h2 className="mt-4 font-serif text-3xl text-navy md:text-4xl lg:text-5xl">
              Recognition Worth Remembering
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {VALUE_PROPS.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="flex flex-col items-center gap-4 rounded-2xl border border-card-border bg-white p-8 text-center shadow-sm"
              >
                <span className="flex size-14 items-center justify-center rounded-full border border-gold/50 text-gold">
                  <Icon className="size-6" aria-hidden="true" strokeWidth={1.5} />
                </span>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-navy">
                  {title}
                </h3>
                <p className="text-sm leading-relaxed text-[#6B7280]">{body}</p>
              </div>
            ))}
          </div>

          <div className="mt-16">
            <p className="text-center text-xs font-semibold uppercase tracking-[0.25em] text-body/50">
              Trusted Across
            </p>
            <div className="mt-8 grid grid-cols-2 gap-8 sm:grid-cols-4">
              {TRUSTED_ACROSS.map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="flex flex-col items-center gap-3 text-center"
                >
                  <Icon
                    className="size-8 text-gold"
                    aria-hidden="true"
                    strokeWidth={1.5}
                  />
                  <span className="text-sm font-medium text-navy">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
