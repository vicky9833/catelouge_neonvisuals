"use client";

// CollectionBrowser - client wrapper that wires FilterBar to the collection
// grid (Req 2.3, 2.4, 2.5, 2.6, 2.7, 2.8).
//
// The collection page is a Server Component rendered with ISR; it cannot own
// interactive state. This thin client component receives the collection's
// already-active products (fetched server-side, active-only enforced by RLS)
// and the available tags, owns the FilterBar state, and applies the pure
// helpers from `@/lib/catalog` to derive the visible products:
//
//   searchProducts → filterByTags → sortProducts
//
// Because this component owns the state, the active search term and tag
// selection are RETAINED when the result set is empty - the empty state renders
// while FilterBar keeps showing the active criteria (Req 2.8). The default sort
// is "Newest" (Req 2.5).
import * as React from "react";

import {
  DEFAULT_SORT,
  FilterBar,
  type FilterState,
} from "@/components/catalog/FilterBar";
import { ProductGrid } from "@/components/catalog/ProductGrid";
import {
  filterByTags,
  searchProducts,
  sortProducts,
} from "@/lib/catalog";
import type { Product } from "@/lib/products";

export interface CollectionBrowserProps {
  /** Active products belonging to the collection (display-ordered server-side). */
  products: Product[];
  /** All distinct tags across the collection's active products. */
  tags: string[];
}

export function CollectionBrowser({ products, tags }: CollectionBrowserProps) {
  const [filters, setFilters] = React.useState<FilterState>({
    search: "",
    sort: DEFAULT_SORT,
    tags: [],
  });

  // Derive the visible products from the current criteria. Each helper is pure;
  // searching narrows by name/tagline/tags, tag-filtering narrows by selection,
  // and sorting reorders (defaulting to "Newest").
  const visible = React.useMemo(() => {
    const searched = searchProducts(products, filters.search);
    const tagged = filterByTags(searched, filters.tags);
    return sortProducts(tagged, filters.sort);
  }, [products, filters]);

  return (
    <div className="space-y-8">
      <FilterBar tags={tags} value={filters} onChange={setFilters} />

      {visible.length > 0 ? (
        // Collection grid: 2 columns on mobile, 3 on tablet (md), 4 on desktop
        // (lg+). twMerge resolves these against ProductGrid's base columns.
        <ProductGrid
          products={visible}
          className="grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
        />
      ) : (
        // Empty state (Req 2.8). FilterBar above retains the active search term
        // and tag selection because this component still owns that state.
        <div className="rounded-lg border border-card-border bg-cream p-10 text-center">
          <p className="text-lg font-semibold text-navy">
            No products match the current criteria
          </p>
          <p className="mt-1 text-body/70">
            Try adjusting your search or clearing some filters.
          </p>
        </div>
      )}
    </div>
  );
}

export default CollectionBrowser;
