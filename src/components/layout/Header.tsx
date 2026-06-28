"use client";

// Header - client component (FIX 1: Header & navigation).
//
// A clean, premium navy (#1A1A2E) header (~64px tall) that stays fully visible
// at the top of the viewport while the page scrolls. It uses `position: fixed`
// to remain compatible with the root layout's `pt-16` body offset.
//
// Desktop (>= 1024px) shows at most FOUR items - never the full list of 11
// collections:
//   [NEON VISUALS logo] ... [All Products] [Collections ▾] [WhatsApp Us]
// "Collections" opens a mega-menu (`CollectionsMenu`) listing all 11
// collections; "WhatsApp Us" is a gold general-enquiry CTA (`EnquiryButton`).
//
// Mobile (< 1024px) collapses to [☰] [NEON VISUALS] [WhatsApp]; the hamburger
// opens a full drawer (`MobileNav`) listing every collection vertically plus
// All Products and WhatsApp.
//
// This is a client component because the mega-menu and mobile drawer own
// open/closed state and the header listens for scroll to apply elevation.
import * as React from "react";
import Link from "next/link";

import { EnquiryButton } from "@/components/catalog/EnquiryButton";
import { CollectionsMenu } from "@/components/layout/CollectionsMenu";
import { MobileNav } from "@/components/layout/MobileNav";
import { COLLECTIONS } from "@/lib/collections";
import type { Collection, CollectionCode } from "@/lib/collections";
import { cn } from "@/lib/utils";

export interface HeaderProps {
  /** Collections shown in the mega-menu / drawer. Defaults to all 11 (A–K). */
  collections?: readonly Collection[];
  /**
   * Optional per-collection product counts, keyed by code. When provided the
   * mega-menu and drawer show a count under each collection name; when omitted
   * the count is gracefully hidden (the header is a client component and the
   * root layout does not supply counts).
   */
  collectionCounts?: Partial<Record<CollectionCode, number>>;
  /** Where "All Products" links to. Defaults to the All Products page. */
  allProductsHref?: string;
}

export function Header({
  collections = COLLECTIONS,
  collectionCounts,
  allProductsHref = "/products",
}: HeaderProps) {
  const [scrolled, setScrolled] = React.useState(false);

  // Subtle elevation once the page is scrolled. The header remains fixed and
  // fully visible regardless; this only adds a shadow + hairline for depth.
  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 bg-navy text-warm-white",
        "transition-shadow duration-200",
        scrolled
          ? "shadow-lg shadow-black/20"
          : "border-b border-white/5",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Mobile hamburger trigger (< 1024px), left-aligned. */}
        <MobileNav
          collections={collections}
          counts={collectionCounts}
          allProductsHref={allProductsHref}
        />

        {/* Brand wordmark. Centered on mobile, leading on desktop. */}
        <Link
          href="/"
          aria-label="Neon Visuals - home"
          className="flex items-center gap-2"
        >
          <BrandMark />
          <span className="text-base font-semibold tracking-tight">
            <span className="text-warm-white">NEON</span>{" "}
            <span className="text-gold">VISUALS</span>
          </span>
        </Link>

        {/* Desktop navigation (>= 1024px): max 4 items, never 11. */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-1 lg:flex"
        >
          <Link
            href={allProductsHref}
            className="rounded-md px-3 py-2 text-sm font-medium text-warm-white/85 transition-colors hover:text-gold"
          >
            All Products
          </Link>

          <CollectionsMenu
            collections={collections}
            counts={collectionCounts}
          />

          <EnquiryButton
            variant="general"
            className="ml-2 h-9 rounded-full px-5"
          >
            WhatsApp Us
          </EnquiryButton>
        </nav>

        {/* Mobile WhatsApp CTA (< 1024px), right-aligned. */}
        <div className="lg:hidden">
          <EnquiryButton
            variant="general"
            className="h-9 rounded-full px-4"
          >
            WhatsApp
          </EnquiryButton>
        </div>
      </div>
    </header>
  );
}

/**
 * Inline brand mark: a stylised gold gift box held in open hands. Acts as a
 * placeholder for a supplied `/logo` asset while keeping the header
 * self-contained and dependency-free.
 */
function BrandMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="text-gold"
    >
      <rect x="9" y="10" width="14" height="9" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16 10v9" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M16 10c-1.6-2.4-5-2.4-5 0 0 .9.8 1.4 2 1.4M16 10c1.6-2.4 5-2.4 5 0 0 .9-.8 1.4-2 1.4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M6 21c2 3 5 4 10 4s8-1 10-4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default Header;
