// CollectionCard - collection grid tile (Req 1.4, 13.3, 13.6).
//
// Presentational server component for the homepage collection grid. Shows a
// large Lucide icon for the collection, its name, the active-product count, a
// "From {lowest price}" starting price in Indian format, and a "View
// Collection →" affordance. The whole tile links to `/{slug}`.
import {
  CreditCard,
  Crown,
  Cpu,
  Gift,
  GraduationCap,
  Handshake,
  Heart,
  Leaf,
  Package,
  PartyPopper,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import type { Collection, CollectionCode } from "@/lib/collections";
import { cn, formatINR } from "@/lib/utils";

/** Lucide icon associated with each collection code (A–K). */
export const COLLECTION_ICONS: Record<CollectionCode, LucideIcon> = {
  A: Handshake, // Welcome & Onboarding
  B: Trophy, // Milestone & Anniversary
  C: Crown, // CEO & Leadership
  D: PartyPopper, // Festive & Seasonal
  E: Heart, // Client Appreciation
  F: Package, // Experience Kits
  G: Cpu, // Tech-Forward & Digital
  H: Leaf, // Sustainability & Eco
  I: Gift, // Events & General Gifts
  J: GraduationCap, // College Events
  K: CreditCard, // Visiting Cards & Stationery
};

export interface CollectionCardProps {
  collection: Collection;
  /** Number of active products in the collection. */
  productCount: number;
  /** Lowest single-unit price among active products, or `null` when none. */
  lowestPrice: number | null;
  /**
   * Highest single-unit price among active products, or `null` when none.
   * Accepted for prop compatibility with the collection hero; not displayed on
   * the compact card.
   */
  highestPrice?: number | null;
  className?: string;
}

/**
 * Render a single collection tile linking to `/{slug}`.
 */
export function CollectionCard({
  collection,
  productCount,
  lowestPrice,
  className,
}: CollectionCardProps) {
  const Icon = COLLECTION_ICONS[collection.code];

  return (
    <Link
      href={`/${collection.slug}`}
      className={cn(
        "group flex flex-col gap-4 rounded-2xl border border-[#EDE9E3] bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
        className,
      )}
    >
      {/* Large gold collection icon. */}
      <span className="flex size-14 items-center justify-center rounded-2xl bg-cream text-gold transition-colors group-hover:bg-navy">
        <Icon className="size-8" aria-hidden="true" />
      </span>

      <h3 className="text-lg font-bold text-navy">{collection.name}</h3>

      <p className="text-sm text-body/60">
        {productCount} {productCount === 1 ? "product" : "products"}
      </p>

      {lowestPrice !== null && (
        <p className="text-sm text-body/70">
          From{" "}
          <span className="font-numeric font-semibold text-gold">
            {formatINR(lowestPrice)}
          </span>
        </p>
      )}

      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-gold transition-colors group-hover:text-navy">
        View Collection
        <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
          →
        </span>
      </span>
    </Link>
  );
}
