// CollectionHero - compact navy collection page hero (Req 2.x, 2.9).
//
// Renders the hero block at the top of a collection page: a breadcrumb
// (Home > [Collection]), a large gold collection icon, the collection name as
// the page H1, an optional description, the active-product count and price
// range, and an "Enquire About This Collection →" WhatsApp CTA. Server
// component; the enquiry CTA is a nested client component.
import Link from "next/link";

import { COLLECTION_ICONS } from "@/components/catalog/CollectionCard";
import { EnquiryButton } from "@/components/catalog/EnquiryButton";
import type { Collection } from "@/lib/collections";
import { cn, formatINR } from "@/lib/utils";

export interface CollectionHeroProps {
  collection: Collection;
  /** Number of active products in the collection. */
  productCount: number;
  /** Lowest single-unit price among active products, or `null` when none. */
  lowestPrice?: number | null;
  /** Highest single-unit price among active products, or `null` when none. */
  highestPrice?: number | null;
  /** Optional short tagline for the collection. */
  tagline?: string;
  /** Optional longer description for the collection. */
  description?: string;
  className?: string;
}

/**
 * Format the price range line: a single price when low and high match (or only
 * one is known), a range otherwise, and nothing when no price is available.
 */
function formatPriceRange(
  lowestPrice: number | null | undefined,
  highestPrice: number | null | undefined,
): string | null {
  const low = lowestPrice ?? null;
  const high = highestPrice ?? null;

  if (low === null && high === null) {
    return null;
  }
  if (low !== null && high !== null && low !== high) {
    return `${formatINR(low)} – ${formatINR(high)}`;
  }
  // Fall back to whichever single price is defined.
  const single = low ?? high;
  return single === null ? null : `From ${formatINR(single)}`;
}

/**
 * Render the compact navy collection hero block.
 */
export function CollectionHero({
  collection,
  productCount,
  lowestPrice,
  highestPrice,
  tagline,
  description,
  className,
}: CollectionHeroProps) {
  const priceRange = formatPriceRange(lowestPrice, highestPrice);
  const Icon = COLLECTION_ICONS[collection.code];

  return (
    <section className={cn("bg-navy px-6 py-10 text-warm-white", className)}>
      <div className="mx-auto max-w-7xl">
        {/* Breadcrumb: Home > [Collection] */}
        <nav aria-label="Breadcrumb" className="text-sm text-warm-white/60">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="transition-colors hover:text-gold">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li className="text-warm-white" aria-current="page">
              {collection.name}
            </li>
          </ol>
        </nav>

        <div className="mt-6 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-5">
            {/* Large gold collection icon. */}
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-warm-white/5 text-gold ring-1 ring-gold/30">
              <Icon className="size-9" aria-hidden="true" />
            </span>

            <div className="space-y-3">
              <h1 className="text-3xl font-bold md:text-4xl">
                {collection.name}
              </h1>

              {tagline && <p className="text-lg text-gold">{tagline}</p>}

              {description && (
                <p className="max-w-2xl leading-relaxed text-warm-white/80">
                  {description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-warm-white/70">
                <span>
                  {productCount} {productCount === 1 ? "product" : "products"}
                </span>
                {priceRange && (
                  <span className="font-numeric text-gold">{priceRange}</span>
                )}
              </div>
            </div>
          </div>

          {/* Collection-level WhatsApp enquiry (Req 2.9). */}
          <EnquiryButton
            variant="collection"
            collectionName={collection.name}
            className="shrink-0"
          >
            Enquire About This Collection →
          </EnquiryButton>
        </div>
      </div>
    </section>
  );
}
