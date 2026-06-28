// BulkPricingNote - volume pricing table (Req 3.6, 3.7).
//
// Renders a volume pricing table whenever a product has at least one defined
// bulk tier (priceBulk25 / priceBulk100). The first row is always the
// single-unit price (1-24 units …), followed by each defined bulk tier in
// ascending quantity order:
//   1-24 units    ₹899/unit
//   25-99 units   ₹799/unit   (only when priceBulk25 is defined)
//   100+ units    ₹699/unit   (only when priceBulk100 is defined)
//
// The upper bound of each row is derived from the next defined tier, so a
// product with only one bulk tier collapses to two rows. When no bulk tier is
// defined the component renders nothing and the single-unit price stands alone.
// Server component.
import { bulkTiers } from "@/lib/catalog";
import type { Product } from "@/lib/products";
import { cn, formatINR } from "@/lib/utils";

export interface BulkPricingNoteProps {
  product: Product;
  className?: string;
}

interface PriceRow {
  label: string;
  price: number;
}

/**
 * Render the volume pricing table for a product. Returns `null` when neither
 * bulk tier is defined (Req 3.7) so the caller shows only the single-unit
 * price.
 */
export function BulkPricingNote({ product, className }: BulkPricingNoteProps) {
  const tiers = bulkTiers(product);

  if (tiers.length === 0) {
    return null;
  }

  // Base (single-unit) row spans up to the first defined bulk tier.
  const firstMin = tiers[0].minQuantity;
  const rows: PriceRow[] = [
    { label: `1-${firstMin - 1} units`, price: product.price },
  ];

  tiers.forEach((tier, index) => {
    const next = tiers[index + 1];
    const label = next
      ? `${tier.minQuantity}-${next.minQuantity - 1} units`
      : `${tier.minQuantity}+ units`;
    rows.push({ label, price: tier.price });
  });

  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl border border-[#EDE9E3] bg-[#F5F0E8]",
        className,
      )}
    >
      <h3 className="border-b border-[#EDE9E3] px-4 py-2 text-sm font-semibold text-navy">
        Volume pricing
      </h3>
      <table className="w-full text-sm">
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.label}
              className="border-b border-[#EDE9E3] last:border-b-0"
            >
              <td className="px-4 py-2 text-body/70">{row.label}</td>
              <td className="px-4 py-2 text-right">
                <span className="font-numeric font-semibold text-gold">
                  {formatINR(row.price, 0)}
                </span>
                <span className="ml-0.5 text-xs font-normal text-gold/75">
                  /unit
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default BulkPricingNote;
