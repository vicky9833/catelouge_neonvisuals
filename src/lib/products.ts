// Product domain type + row mapping (Req 4.1).
// Data-access functions (Supabase queries) are added in a later task; this
// module currently defines the Product shape, the sort options, and the
// snake_case (Supabase) → camelCase mapper used by the data-access layer.
import type {
  CollectionCode,
  CollectionSummary,
  PersonalisationType,
} from "@/lib/collections";
import {
  computeCollectionSummaries,
  orderForDisplay,
  relatedProducts,
  selectBestsellers,
} from "@/lib/catalog";
import { createServerAnonClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface Product {
  id: string; // UUID
  sku: string; // unique
  name: string;
  slug: string; // unique
  tagline: string | null;
  description: string | null;
  collectionCode: CollectionCode;
  collectionName: string;
  price: number; // single-unit, NUMERIC(12,2)
  priceBulk25: number | null;
  priceBulk100: number | null;
  personalisationBasePrice: number | null;
  personalisationPremiumPrice: number | null;
  materials: string | null;
  dimensions: string | null;
  weight: string | null;
  leadTime: number | null; // business days 0-365
  moq: number; // >= 1
  personalisationTypes: PersonalisationType[];
  personalisationDescription: string | null;
  imageUrl: string | null; // primary image
  galleryImages: string[];
  wowFactor: number; // 1-10
  deskTest: boolean;
  isNew: boolean;
  isBestseller: boolean;
  isActive: boolean;
  tags: string[];
  sortOrder: number; // >= 0
  metaTitle: string | null;
  metaDescription: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SortOption =
  | "price-asc" | "price-desc" | "bestsellers" | "newest";

/**
 * Shape of a raw `products` row as returned by Supabase/PostgREST (snake_case).
 * Monetary columns are `NUMERIC(12,2)` and may arrive as a number or a string,
 * so the mapper coerces them defensively.
 */
export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  collection_code: string;
  collection_name: string;
  price: number | string;
  price_bulk_25: number | string | null;
  price_bulk_100: number | string | null;
  personalisation_base_price: number | string | null;
  personalisation_premium_price: number | string | null;
  materials: string | null;
  dimensions: string | null;
  weight: string | null;
  lead_time: number | string | null;
  moq: number | string;
  personalisation_types: string[] | null;
  personalisation_description: string | null;
  image_url: string | null;
  gallery_images: string[] | null;
  wow_factor: number | string;
  desk_test: boolean;
  is_new: boolean;
  is_bestseller: boolean;
  is_active: boolean;
  tags: string[] | null;
  sort_order: number | string;
  meta_title: string | null;
  meta_description: string | null;
  created_at: string;
  updated_at: string;
}

function toNumber(value: number | string): number {
  return typeof value === "number" ? value : Number(value);
}

function toNullableNumber(value: number | string | null): number | null {
  return value === null || value === undefined ? null : toNumber(value);
}

/**
 * Convert a snake_case Supabase `products` row into the camelCase `Product`
 * domain type. Numeric columns are coerced to numbers and array columns
 * default to empty arrays when null.
 */
export function mapRowToProduct(row: ProductRow): Product {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description,
    collectionCode: row.collection_code as CollectionCode,
    collectionName: row.collection_name,
    price: toNumber(row.price),
    priceBulk25: toNullableNumber(row.price_bulk_25),
    priceBulk100: toNullableNumber(row.price_bulk_100),
    personalisationBasePrice: toNullableNumber(row.personalisation_base_price),
    personalisationPremiumPrice: toNullableNumber(row.personalisation_premium_price),
    materials: row.materials,
    dimensions: row.dimensions,
    weight: row.weight,
    leadTime: toNullableNumber(row.lead_time),
    moq: toNumber(row.moq),
    personalisationTypes: (row.personalisation_types ?? []) as PersonalisationType[],
    personalisationDescription: row.personalisation_description,
    imageUrl: row.image_url,
    galleryImages: row.gallery_images ?? [],
    wowFactor: toNumber(row.wow_factor),
    deskTest: row.desk_test,
    isNew: row.is_new,
    isBestseller: row.is_bestseller,
    isActive: row.is_active,
    tags: row.tags ?? [],
    sortOrder: toNumber(row.sort_order),
    metaTitle: row.meta_title,
    metaDescription: row.meta_description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Data-access functions (server-only) - task 10.2
// ---------------------------------------------------------------------------
//
// Public reads go through the anon (RLS-bound) client from
// `@/lib/supabase/server`, so the database only ever returns `is_active = true`
// rows - the active-only filtering is enforced by Row-Level Security, not by
// these functions. The single admin read uses the service-role client from
// `@/lib/supabase/admin`, which bypasses RLS to include inactive products.
//
// Each function fetches rows, maps them to the camelCase `Product` type, and
// composes the pure helpers in `@/lib/catalog` for ordering/selection so the
// business logic stays framework-free and unit/property testable.

/** Every `products` column, selected as snake_case for the row mapper. */
const PRODUCT_COLUMNS = "*";

/**
 * Active products in a collection (Req 2.2, 4.11), ordered by `sortOrder` asc
 * then `sku` asc via `orderForDisplay`. Active-only is enforced by RLS.
 *
 * Build/ISR resilience: if the underlying query errors (e.g. the `products`
 * table is not yet provisioned/seeded, the schema is empty, or the DB is
 * unreachable), this logs a concise warning and returns an empty list instead
 * of throwing, so static generation can succeed independent of DB state. Real
 * data appears once the DB is live (ISR, revalidate=300).
 */
export async function getActiveProductsByCollection(
  code: CollectionCode,
): Promise<Product[]> {
  const supabase = createServerAnonClient();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("collection_code", code);

  if (error) {
    console.warn(
      `[products] getActiveProductsByCollection(${code}) failed; returning empty list: ${error.message}`,
    );
    return [];
  }

  const products = (data ?? []).map((row) => mapRowToProduct(row as ProductRow));
  return orderForDisplay(products);
}

/**
 * A single active product by its slug (Req 3.1), or `null` when no active
 * product matches. Active-only is enforced by RLS.
 *
 * Build/ISR resilience: if the underlying query errors (e.g. missing table /
 * empty schema / unreachable DB), this logs a concise warning and returns
 * `null` instead of throwing. At request time a `null` result drives the
 * page's `notFound()` behaviour, which remains correct for genuinely missing
 * products.
 */
export async function getActiveProductBySlug(slug: string): Promise<Product | null> {
  const supabase = createServerAnonClient();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.warn(
      `[products] getActiveProductBySlug('${slug}') failed; returning null: ${error.message}`,
    );
    return null;
  }

  return data ? mapRowToProduct(data as ProductRow) : null;
}

/**
 * Active bestsellers for the homepage (Req 1.2), clamped to `limit` by
 * `selectBestsellers`. Active-only is enforced by RLS; `is_bestseller` is
 * additionally filtered at the query level for efficiency.
 *
 * Build/ISR resilience: if the underlying query errors (e.g. missing table /
 * empty schema / unreachable DB), this logs a concise warning and returns an
 * empty list instead of throwing, so the homepage degrades to its graceful
 * empty state at build time.
 */
export async function getBestsellers(limit?: number): Promise<Product[]> {
  const supabase = createServerAnonClient();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("is_bestseller", true);

  if (error) {
    console.warn(
      `[products] getBestsellers() failed; returning empty list: ${error.message}`,
    );
    return [];
  }

  const products = (data ?? []).map((row) => mapRowToProduct(row as ProductRow));
  return selectBestsellers(products, limit);
}

/**
 * Related products for a detail page (Req 3.9): active products in the same
 * collection as `product`, excluding `product` itself, clamped to `limit`
 * (default 4) by `relatedProducts`. Active-only is enforced by RLS.
 *
 * Build/ISR resilience: if the underlying query errors (e.g. missing table /
 * empty schema / unreachable DB), this logs a concise warning and returns an
 * empty list instead of throwing, so the detail page simply omits the related
 * section.
 */
export async function getRelatedProducts(
  product: Product,
  limit = 4,
): Promise<Product[]> {
  const supabase = createServerAnonClient();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("collection_code", product.collectionCode);

  if (error) {
    console.warn(
      `[products] getRelatedProducts('${product.slug}') failed; returning empty list: ${error.message}`,
    );
    return [];
  }

  const candidates = (data ?? []).map((row) => mapRowToProduct(row as ProductRow));
  return relatedProducts(product, candidates, limit);
}

/**
 * Per-collection summaries for the homepage grid (Req 1.4): active product
 * count and lowest active single-unit price for each of the 11 collections,
 * computed by `computeCollectionSummaries`. Active-only is enforced by RLS.
 *
 * Build/ISR resilience: if the underlying query errors (e.g. missing table /
 * empty schema / unreachable DB), this logs a concise warning and returns an
 * empty list instead of throwing, so the homepage grid degrades to empty
 * summaries at build time.
 */
export async function getCollectionSummaries(): Promise<CollectionSummary[]> {
  const supabase = createServerAnonClient();
  const { data, error } = await supabase.from("products").select(PRODUCT_COLUMNS);

  if (error) {
    console.warn(
      `[products] getCollectionSummaries() failed; returning empty list: ${error.message}`,
    );
    return [];
  }

  const products = (data ?? []).map((row) => mapRowToProduct(row as ProductRow));
  return computeCollectionSummaries(products);
}

/**
 * ALL products including inactive ones for the admin dashboard (Req 7.1),
 * ordered by `sortOrder` asc then `sku` asc. Uses the service-role client,
 * which bypasses RLS - server-only.
 */
export async function getAllProductsForAdmin(): Promise<Product[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("products").select(PRODUCT_COLUMNS);

  if (error) {
    throw new Error(`Failed to load products for admin: ${error.message}`);
  }

  const products = (data ?? []).map((row) => mapRowToProduct(row as ProductRow));
  return orderForDisplay(products);
}

/**
 * ALL active products across every collection for the "All Products" page
 * (Req 2). Reads through the anon (RLS-bound) client, so the database only
 * ever returns `is_active = true` rows - active-only is enforced by RLS, not
 * by this function. Rows are mapped to the camelCase `Product` type and
 * returned in display order (ascending `sortOrder`, ties broken by ascending
 * `sku`) via `orderForDisplay`.
 *
 * Build/ISR resilience: if the underlying query errors (e.g. the `products`
 * table is not yet provisioned/seeded, the schema is empty, or the DB is
 * unreachable), this logs a concise warning and returns an empty list instead
 * of throwing, so static generation can succeed independent of DB state. Real
 * data appears once the DB is live (ISR, revalidate=300).
 */
export async function getAllActiveProducts(): Promise<Product[]> {
  const supabase = createServerAnonClient();
  const { data, error } = await supabase.from("products").select(PRODUCT_COLUMNS);

  if (error) {
    console.warn(
      `[products] getAllActiveProducts() failed; returning empty list: ${error.message}`,
    );
    return [];
  }

  const products = (data ?? []).map((row) => mapRowToProduct(row as ProductRow));
  return orderForDisplay(products);
}
