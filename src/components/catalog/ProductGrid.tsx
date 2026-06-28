// ProductGrid - responsive product grid wrapper (Req 12.1, 12.2, 12.3).
//
// Lays out ProductCards in a responsive grid: 2 columns on mobile (gap-3), 3
// columns on tablet (>= 768px, Tailwind `md`), and 4 columns on desktop
// (>= 1024px, Tailwind `lg`). Server component.
import type { Product } from "@/lib/products";
import { cn } from "@/lib/utils";
import { ProductCard } from "./ProductCard";

export interface ProductGridProps {
  products: Product[];
  className?: string;
}

/**
 * Render the supplied products in a responsive 2 / 3 / 4 column grid.
 */
export function ProductGrid({ products, className }: ProductGridProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4",
        className,
      )}
    >
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}
