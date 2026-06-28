// PersonalisationInfo - personalisation types + pricing (Req 3.8).
//
// Displays a product's personalisation methods (with an icon + human label),
// the base/premium personalisation pricing, and an optional description. Also
// exports the shared label/icon maps so other catalog components (e.g.
// ProductCard) render personalisation types consistently. Server component.
import {
  Printer,
  Scissors,
  Stamp,
  Zap,
  type LucideIcon,
} from "lucide-react";

import type { PersonalisationType } from "@/lib/collections";
import { cn } from "@/lib/utils";
import { PriceTag } from "./PriceTag";

/** Human-readable label for each personalisation method (Req 3.8, 4.7). */
export const PERSONALISATION_LABELS: Record<PersonalisationType, string> = {
  laser_engrave: "Laser Engraving",
  embroidery: "Embroidery",
  print: "Printing",
  deboss: "Debossing",
};

/** Lucide icon associated with each personalisation method. */
export const PERSONALISATION_ICONS: Record<PersonalisationType, LucideIcon> = {
  laser_engrave: Zap,
  embroidery: Scissors,
  print: Printer,
  deboss: Stamp,
};

export interface PersonalisationInfoProps {
  /** The personalisation methods available for the product. */
  types: PersonalisationType[];
  /** Base personalisation price, or `null` when undefined. */
  basePrice: number | null;
  /** Premium personalisation price, or `null` when undefined. */
  premiumPrice: number | null;
  /** Optional free-text description of the personalisation offering. */
  description: string | null;
  /** Additional classes merged onto the wrapper. */
  className?: string;
}

/**
 * Render the personalisation section of a product detail page (Req 3.8): the
 * available methods as labelled pills, base/premium pricing, and a description.
 * Renders nothing when the product carries no personalisation information at
 * all, so callers can include it unconditionally.
 */
export function PersonalisationInfo({
  types,
  basePrice,
  premiumPrice,
  description,
  className,
}: PersonalisationInfoProps) {
  const hasInfo =
    types.length > 0 ||
    basePrice !== null ||
    premiumPrice !== null ||
    (description !== null && description.length > 0);

  if (!hasInfo) {
    return null;
  }

  return (
    <section className={cn("space-y-4", className)}>
      <h3 className="text-lg font-semibold text-navy">
        <span aria-hidden="true">✨ </span>Personalisation Included
      </h3>

      {types.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {types.map((type) => {
            const Icon = PERSONALISATION_ICONS[type];
            return (
              <li
                key={type}
                className="inline-flex items-center gap-1.5 rounded-full border border-card-border bg-cream px-3 py-1 text-sm text-body"
              >
                <Icon className="size-4 text-gold" aria-hidden="true" />
                {PERSONALISATION_LABELS[type]}
              </li>
            );
          })}
        </ul>
      )}

      {(basePrice !== null || premiumPrice !== null) && (
        <dl className="grid gap-2 text-sm">
          {basePrice !== null && (
            <div className="flex items-center justify-between gap-4">
              <dt className="text-body/70">Base personalisation</dt>
              <dd>
                <PriceTag value={basePrice} />
              </dd>
            </div>
          )}
          {premiumPrice !== null && (
            <div className="flex items-center justify-between gap-4">
              <dt className="text-body/70">Premium personalisation</dt>
              <dd>
                <PriceTag value={premiumPrice} />
              </dd>
            </div>
          )}
        </dl>
      )}

      {description !== null && description.length > 0 && (
        <p className="text-sm leading-relaxed text-body/80">{description}</p>
      )}
    </section>
  );
}
