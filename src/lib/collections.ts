// Collection domain types + helpers (Req 2.1, 4.5).
// Static metadata lives in `src/data/collections.ts`; this module owns the
// types and the lookup helpers and re-exports the COLLECTIONS constant so
// callers have a single import surface (`@/lib/collections`).
import { COLLECTIONS } from "@/data/collections";

/** Single-letter collection codes A–K (Req 4.5/4.6). */
export type CollectionCode =
  | "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J" | "K";

/** A product grouping identified by its code, with a display name and route slug. */
export interface Collection {
  code: CollectionCode;
  name: string; // e.g. "Welcome & Onboarding"
  slug: string; // route segment, e.g. "welcome-onboarding"
  sortOrder: number;
}

/** Personalisation methods (Req 4.7/4.8). */
export type PersonalisationType =
  | "laser_engrave" | "embroidery" | "print" | "deboss";

/**
 * Summary of a collection for the homepage collection grid (Req 1.4):
 * product count and the lowest single-unit price among its active products
 * (`null` when the collection has no active products).
 */
export interface CollectionSummary {
  code: CollectionCode;
  name: string;
  slug: string;
  productCount: number;
  lowestPrice: number | null;
}

export { COLLECTIONS };

/** Look up a collection by its single-letter code, or `undefined` if unknown. */
export function getCollectionByCode(
  code: string,
): Collection | undefined {
  return COLLECTIONS.find((collection) => collection.code === code);
}

/** Look up a collection by its route slug, or `undefined` if unknown. */
export function getCollectionBySlug(
  slug: string,
): Collection | undefined {
  return COLLECTIONS.find((collection) => collection.slug === slug);
}
