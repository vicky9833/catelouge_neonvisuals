// CategoryNav - horizontal collection navigation (Req 12.x navigation aid).
//
// A horizontally scrollable row of pills linking to every one of the 11
// collections. Defaults to the static COLLECTIONS list but accepts an explicit
// list for testability. Server component.
import Link from "next/link";

import { COLLECTIONS, type Collection } from "@/lib/collections";
import { cn } from "@/lib/utils";

export interface CategoryNavProps {
  /** Collections to render; defaults to all 11 (A–K). */
  collections?: readonly Collection[];
  /** Slug of the currently active collection, highlighted when present. */
  activeSlug?: string;
  className?: string;
}

/**
 * Render a horizontally scrollable list of collection pills linking to
 * `/{slug}` for each collection.
 */
export function CategoryNav({
  collections = COLLECTIONS,
  activeSlug,
  className,
}: CategoryNavProps) {
  return (
    <nav
      aria-label="Collections"
      className={cn("w-full overflow-x-auto", className)}
    >
      <ul className="flex w-max gap-2 py-1">
        {collections.map((collection) => {
          const isActive = collection.slug === activeSlug;
          return (
            <li key={collection.code}>
              <Link
                href={`/${collection.slug}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-block whitespace-nowrap rounded-full border px-4 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                  isActive
                    ? "border-navy bg-navy text-warm-white"
                    : "border-card-border bg-card text-body hover:border-gold hover:text-navy",
                )}
              >
                {collection.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
