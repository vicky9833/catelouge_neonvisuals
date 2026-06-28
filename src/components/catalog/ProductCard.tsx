// ProductCard - product tile for grids (Req 1.7, 2.10, 3.4, 9.10, 13.3, 13.6).
//
// Presentational server component. Shows the product's primary image (or a
// branded navy/gold "NV" placeholder when none) inside a fixed 3/4 cream
// container that always shows the image at its natural proportions (never
// cropped, stretched, or enlarged), a collection badge, the name (clamped to 2
// lines), tagline (clamped to 1 line), Indian-formatted pricing, the
// personalisation method, and a gold "View Details" affordance. The entire
// card links to the product detail page and lifts on hover.
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { Product } from "@/lib/products";
import { cn } from "@/lib/utils";
import {
  PERSONALISATION_ICONS,
  PERSONALISATION_LABELS,
} from "./PersonalisationInfo";
import { PriceTag } from "./PriceTag";

export interface ProductCardProps {
  product: Product;
  className?: string;
}

/**
 * Branded fallback shown when a product has no stored image (Req 9.10): a navy
 * background with a gold "NV" monogram and the product name.
 */
function PlaceholderImage({ name }: { name: string }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg bg-navy p-4 text-center">
      <span className="font-numeric text-4xl font-bold tracking-wide text-gold">
        NV
      </span>
      <span className="line-clamp-2 text-xs text-warm-white/70">{name}</span>
    </div>
  );
}

/**
 * Render a single product card linking to `/product/{slug}`.
 */
export function ProductCard({ product, className }: ProductCardProps) {
  const {
    slug,
    name,
    tagline,
    price,
    priceBulk100,
    imageUrl,
    collectionName,
    personalisationTypes,
  } = product;

  const personalisationLabel = personalisationTypes
    .map((type) => PERSONALISATION_LABELS[type])
    .join(" · ");
  const PersonalisationIcon = personalisationTypes[0]
    ? PERSONALISATION_ICONS[personalisationTypes[0]]
    : null;

  return (
    <Link
      href={`/product/${slug}`}
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border border-card-border bg-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
        className,
      )}
    >
      {/* Image container - fixed 3/4 cream backdrop. The image is always
          contained (never cropped, stretched, or enlarged beyond natural
          proportions) per FIX 2. */}
      <div className="relative aspect-3/4 w-full overflow-hidden rounded-xl bg-cream p-3">
        {imageUrl ? (
          <div className="relative h-full w-full">
            <Image
              src={imageUrl}
              alt={name}
              fill
              sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="max-h-full max-w-full object-contain"
            />
          </div>
        ) : (
          <PlaceholderImage name={name} />
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-2 p-5">
        <Badge
          variant="outline"
          className="w-fit border-card-border text-xs text-body/60"
        >
          {collectionName}
        </Badge>

        <h3 className="line-clamp-2 text-lg font-semibold leading-snug text-navy">
          {name}
        </h3>

        {tagline && (
          <p className="line-clamp-1 text-sm text-body/70">{tagline}</p>
        )}

        <div className="pt-1">
          <PriceTag
            value={price}
            fractionDigits={0}
            perUnit
            bulkPrice={priceBulk100}
            className="text-xl"
          />
        </div>

        {personalisationLabel && (
          <p className="flex items-center gap-1.5 text-xs text-body/50">
            {PersonalisationIcon && (
              <PersonalisationIcon
                className="size-3.5 text-gold"
                aria-hidden="true"
              />
            )}
            {personalisationLabel}
          </p>
        )}

        <span className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-medium text-gold">
          View Details
          <ArrowRight
            className="size-4 transition-transform duration-300 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </div>
    </Link>
  );
}
