// Pure catalog selection / transform helpers (Req 1.2, 1.3, 1.4, 2.2, ...).
//
// This module holds framework-free, side-effect-free functions that operate on
// in-memory `Product` arrays. They contain no Supabase calls; the data-access
// layer (`src/lib/products.ts`) fetches rows and composes these helpers. Keeping
// the logic pure makes it cheap to cover with property-based tests.
//
// Sections (added incrementally by tasks 5.1, 5.5, 6.1):
//   1. Selection & summary  - selectBestsellers, computeCollectionSummaries,
//                             productsForCollection  (task 5.1)
//   2. Search / sort / filter / ordering - searchProducts, sortProducts,
//                             filterByTags, orderForDisplay  (task 5.5)
import { COLLECTIONS, type CollectionCode, type CollectionSummary, type PersonalisationType } from "@/lib/collections";
import type { Product, SortOption } from "@/lib/products";

// ---------------------------------------------------------------------------
// 1. Selection & summary helpers (task 5.1)
// ---------------------------------------------------------------------------

/**
 * Select the products to surface in the homepage bestsellers section (Req 1.2,
 * 1.3). Returns active bestsellers (`isBestseller && isActive`) clamped to at
 * most `limit`. When fewer than `limit` qualify, all qualifying products are
 * returned, so the returned count is always `min(limit, activeBestsellerCount)`.
 *
 * @param products the candidate products (any mix of active/inactive)
 * @param limit the maximum number to return (defaults to 6)
 */
export function selectBestsellers(products: Product[], limit = 6): Product[] {
  const activeBestsellers = products.filter(
    (product) => product.isBestseller && product.isActive,
  );
  // Guard against negative limits: never return more than 0 in that case.
  const clamp = Math.max(0, limit);
  return activeBestsellers.slice(0, clamp);
}

/**
 * Compute a summary for every one of the 11 collections (Req 1.4). For each
 * collection the summary reports the number of active products in it and the
 * lowest single-unit price among those active products (`null` when the
 * collection has no active products). All 11 collections are always present
 * because the result is derived from the static `COLLECTIONS` list.
 */
export function computeCollectionSummaries(products: Product[]): CollectionSummary[] {
  return COLLECTIONS.map((collection) => {
    const activeMembers = products.filter(
      (product) => product.collectionCode === collection.code && product.isActive,
    );
    const lowestPrice =
      activeMembers.length === 0
        ? null
        : activeMembers.reduce(
            (min, product) => (product.price < min ? product.price : min),
            activeMembers[0].price,
          );
    return {
      code: collection.code,
      name: collection.name,
      slug: collection.slug,
      productCount: activeMembers.length,
      lowestPrice,
    };
  });
}

/**
 * Return the active products belonging to a given collection (Req 2.2): those
 * whose `collectionCode` matches `code` and whose `isActive` is true.
 */
export function productsForCollection(
  products: Product[],
  code: CollectionCode,
): Product[] {
  return products.filter(
    (product) => product.collectionCode === code && product.isActive,
  );
}

// ---------------------------------------------------------------------------
// 2. Search / sort / filter / ordering helpers (task 5.5)
// ---------------------------------------------------------------------------

/**
 * Filter the active products of a collection page by a free-text search term
 * (Req 2.3). Leading and trailing whitespace is trimmed from `term`; the search
 * only acts when the trimmed term is 1–100 characters long. When the trimmed
 * term is in range, the result is the active products whose `name`, `tagline`,
 * or any of whose `tags` contain the trimmed term as a case-insensitive
 * substring. When the trimmed term is empty or longer than 100 characters the
 * term is ignored and all active products are returned (no search applied).
 */
export function searchProducts(products: Product[], term: string): Product[] {
  const activeProducts = products.filter((product) => product.isActive);
  const trimmed = term.trim();

  // Only act on terms of length 1–100 after trimming; otherwise apply no filter.
  if (trimmed.length < 1 || trimmed.length > 100) {
    return activeProducts;
  }

  const needle = trimmed.toLowerCase();
  return activeProducts.filter((product) => {
    const haystacks: string[] = [product.name, product.tagline ?? "", ...product.tags];
    return haystacks.some((value) => value.toLowerCase().includes(needle));
  });
}

/**
 * Reorder products according to the selected sort option (Req 2.4, 2.5). The
 * output is always a stable permutation of the input - no products are added or
 * lost, and products that compare equal under the option keep their original
 * relative order:
 *   - `price-asc`    ascending single-unit price
 *   - `price-desc`   descending single-unit price
 *   - `bestsellers`  `isBestseller === true` products first
 *   - `newest`       `isNew === true` products first
 *
 * The input array is not mutated; a sorted copy is returned.
 */
export function sortProducts(products: Product[], option: SortOption): Product[] {
  // Copy first so the caller's array is never mutated; Array.prototype.sort is
  // stable, so equal elements preserve their original order.
  const sorted = products.slice();
  switch (option) {
    case "price-asc":
      sorted.sort((a, b) => a.price - b.price);
      break;
    case "price-desc":
      sorted.sort((a, b) => b.price - a.price);
      break;
    case "bestsellers":
      sorted.sort((a, b) => Number(b.isBestseller) - Number(a.isBestseller));
      break;
    case "newest":
      sorted.sort((a, b) => Number(b.isNew) - Number(a.isNew));
      break;
  }
  return sorted;
}

/**
 * Filter the active products of a collection page by a tag selection (Req 2.6).
 * Uses OR logic: when one or more tags are selected, the result contains exactly
 * the active products that share at least one tag with `tags`. When the
 * selection is empty no filter is applied and all active products are returned
 * (the FilterBar's default "no tag filter" state).
 */
export function filterByTags(products: Product[], tags: string[]): Product[] {
  const activeProducts = products.filter((product) => product.isActive);

  // Empty selection applies no tag filter: return all active products.
  if (tags.length === 0) {
    return activeProducts;
  }

  return activeProducts.filter((product) =>
    tags.some((tag) => product.tags.includes(tag)),
  );
}

/**
 * Order products for display within a collection (Req 4.11): ascending
 * `sortOrder`, with ties broken by ascending `sku`. The output is a permutation
 * of the input (no products added or lost) and the input array is not mutated.
 */
export function orderForDisplay(products: Product[]): Product[] {
  return products.slice().sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0;
  });
}

// ---------------------------------------------------------------------------
// 3. Detail / gallery / related helpers (task 6.1)
// ---------------------------------------------------------------------------

/**
 * Compose the ordered image gallery for a product detail page (Req 3.2, 3.3,
 * 9.6). The first stored image is always the primary image, so the result is
 * the primary image (when present) followed by every gallery image in order.
 * When a product has a primary image but no gallery images the result contains
 * only the primary image; when there is no primary image the result is the
 * gallery images alone (typically empty, in which case a placeholder is shown
 * by the UI). The input array is not mutated.
 *
 * @param imageUrl the product's primary image reference (`null` when none)
 * @param galleryImages the remaining stored images, in order
 */
export function buildGallery(
  imageUrl: string | null,
  galleryImages: string[],
): string[] {
  const primary = imageUrl !== null && imageUrl !== undefined ? [imageUrl] : [];
  return [...primary, ...galleryImages];
}

/**
 * Personalisation information grouped for display on a product detail page
 * (Req 3.8): the personalisation types plus base/premium pricing and an
 * optional description.
 */
export interface PersonalisationInfo {
  types: PersonalisationType[];
  basePrice: number | null;
  premiumPrice: number | null;
  description: string | null;
}

/**
 * The set of optional product-detail fields that are actually defined for a
 * product (Req 3.4, 3.5, 3.8). Every key is present only when the corresponding
 * field is defined; undefined (null) fields are omitted entirely.
 */
export interface ProjectedDetailFields {
  tagline?: string;
  description?: string;
  materials?: string;
  dimensions?: string;
  weight?: string;
  leadTime?: number;
  moq?: number;
  personalisation?: PersonalisationInfo;
}

/**
 * Project the detail fields that should be rendered for a product, omitting any
 * field that is not defined (Req 3.4, 3.5, 3.8). The returned object contains a
 * key for tagline, description, materials, dimensions, weight, lead time, MOQ,
 * and personalisation information if and only if that field is defined
 * (non-null); undefined fields are omitted and no defined field is dropped.
 *
 * `moq` is always defined on a `Product` (it carries a default of 1), so it is
 * always present. Personalisation information is treated as defined when the
 * product has at least one personalisation type, a base or premium
 * personalisation price, or a personalisation description.
 */
export function projectDetailFields(product: Product): ProjectedDetailFields {
  const fields: ProjectedDetailFields = {};

  if (product.tagline !== null) {
    fields.tagline = product.tagline;
  }
  if (product.description !== null) {
    fields.description = product.description;
  }
  if (product.materials !== null) {
    fields.materials = product.materials;
  }
  if (product.dimensions !== null) {
    fields.dimensions = product.dimensions;
  }
  if (product.weight !== null) {
    fields.weight = product.weight;
  }
  if (product.leadTime !== null) {
    fields.leadTime = product.leadTime;
  }
  if (product.moq !== null && product.moq !== undefined) {
    fields.moq = product.moq;
  }

  const hasPersonalisation =
    product.personalisationTypes.length > 0 ||
    product.personalisationBasePrice !== null ||
    product.personalisationPremiumPrice !== null ||
    product.personalisationDescription !== null;
  if (hasPersonalisation) {
    fields.personalisation = {
      types: product.personalisationTypes,
      basePrice: product.personalisationBasePrice,
      premiumPrice: product.personalisationPremiumPrice,
      description: product.personalisationDescription,
    };
  }

  return fields;
}

/** A single bulk pricing tier rendered alongside the single-unit price. */
export interface BulkTier {
  minQuantity: number; // 25 or 100
  price: number;
}

/**
 * Return the bulk pricing tiers that are defined for a product (Req 3.6, 3.7).
 * A tier is included for each of `priceBulk25` (min quantity 25) and
 * `priceBulk100` (min quantity 100) that is non-null, in ascending quantity
 * order. The result is empty when both bulk prices are null - the UI then shows
 * the single-unit price without a bulk pricing section.
 */
export function bulkTiers(product: Product): BulkTier[] {
  const tiers: BulkTier[] = [];
  if (product.priceBulk25 !== null) {
    tiers.push({ minQuantity: 25, price: product.priceBulk25 });
  }
  if (product.priceBulk100 !== null) {
    tiers.push({ minQuantity: 100, price: product.priceBulk100 });
  }
  return tiers;
}

/**
 * Select the related products to display on a product detail page (Req 3.9,
 * 3.10). The result contains only active products from the same collection as
 * `product`, never includes `product` itself, and is clamped to at most `limit`
 * (default 4). It is empty when the collection has no other active products.
 * The display order follows the order of `all`; the input array is not mutated.
 *
 * @param product the product whose detail page is being rendered
 * @param all the candidate pool of products to draw related items from
 * @param limit the maximum number of related products to return (defaults to 4)
 */
export function relatedProducts(
  product: Product,
  all: Product[],
  limit = 4,
): Product[] {
  const clamp = Math.max(0, limit);
  return all
    .filter(
      (candidate) =>
        candidate.isActive &&
        candidate.collectionCode === product.collectionCode &&
        candidate.id !== product.id,
    )
    .slice(0, clamp);
}
