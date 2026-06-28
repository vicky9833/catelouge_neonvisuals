// PriceTag - presentational price display (Req 1.4, 1.7, 2.10, 3.4, 13.3, 13.6).
//
// Renders a single-unit (or bulk) price using the shared `formatINR` helper so
// every surface shows Indian digit grouping. Prices are set in the numeric
// font (Space Grotesk) and the brand gold colour to keep pricing visually
// consistent across the catalog. Server component - no client interactivity.
import { cn, formatINR } from "@/lib/utils";

export interface PriceTagProps {
  /** The monetary amount to format (non-negative, within the allowed range). */
  value: number;
  /**
   * Override the number of fraction digits. Defaults to 2 (via `formatINR`) so
   * prices render like `₹1,49,999.00`. Pass `0` for whole-rupee display
   * (`₹1,49,999`) as used on product cards.
   */
  fractionDigits?: number;
  /** When true, append a muted "/unit" suffix after the formatted amount. */
  perUnit?: boolean;
  /**
   * Optional bulk price. When a positive number is supplied, a second
   * "Bulk: from ₹…" line is rendered beneath the main price in a small,
   * muted style (used on product cards when `priceBulk100` exists).
   */
  bulkPrice?: number | null;
  /** Additional classes merged onto the main price element. */
  className?: string;
}

/**
 * Render an Indian-formatted price in the brand gold, numeric font. Pass
 * `perUnit` to append a "/unit" suffix, and `bulkPrice` to add a muted
 * "Bulk: from ₹…" line beneath the main price.
 */
export function PriceTag({
  value,
  fractionDigits,
  perUnit = false,
  bulkPrice,
  className,
}: PriceTagProps) {
  const hasBulk = typeof bulkPrice === "number" && bulkPrice > 0;

  const mainPrice = (
    <span className={cn("font-numeric font-bold text-gold", className)}>
      {formatINR(value, fractionDigits)}
      {perUnit && (
        <span className="ml-1 align-baseline text-[0.6em] font-normal text-body/50">
          /unit
        </span>
      )}
    </span>
  );

  if (!hasBulk) {
    return mainPrice;
  }

  return (
    <span className="flex flex-col gap-0.5">
      {mainPrice}
      <span className="font-numeric text-xs text-body/50">
        Bulk: from {formatINR(bulkPrice, fractionDigits)}
      </span>
    </span>
  );
}
