// SEO / structured-data pure builders (Req 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.9).
//
// Framework-free, side-effect-free helpers that produce SEO strings and
// JSON-LD objects from in-memory domain data. They perform no I/O and read
// configuration only from `process.env.NEXT_PUBLIC_SITE_URL` (with a fixed
// production fallback), which keeps them deterministic and cheap to cover with
// property-based tests. Pages wire these outputs into `generateMetadata` /
// render and into `sitemap.ts` in a later task (13.1 / 13.2).
//
// Implements design Correctness Properties 24, 25, 26, 27, 28.
import {
  COLLECTIONS,
  type Collection,
} from "@/lib/collections";
import type { Product } from "@/lib/products";
import { orderForDisplay, productsForCollection } from "@/lib/catalog";

// ---------------------------------------------------------------------------
// Constants & shared URL helpers
// ---------------------------------------------------------------------------

/** Production fallback base URL when `NEXT_PUBLIC_SITE_URL` is not configured. */
const DEFAULT_SITE_URL = "https://catalog.neonvisuals.in";

/** Default Open Graph image path served for pages without a hero image. */
const DEFAULT_OG_IMAGE_PATH = "/og-default.png";

/** Fixed suffix for every public page title (Req 10.1). */
const TITLE_SUFFIX = "Neon Visuals Catalog - Premium Corporate Gifting";

/**
 * Resolve the site base URL from `NEXT_PUBLIC_SITE_URL`, falling back to the
 * production domain. Any trailing slashes are stripped so callers can safely
 * concatenate absolute paths (which always start with "/").
 */
export function siteBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? DEFAULT_SITE_URL;
  const trimmed = raw.trim();
  const base = trimmed.length > 0 ? trimmed : DEFAULT_SITE_URL;
  return base.replace(/\/+$/, "");
}

/** Absolute URL for the homepage (always ends with a trailing slash). */
function homeUrl(): string {
  return `${siteBaseUrl()}/`;
}

/** Absolute URL for a collection page: `{base}/{collectionSlug}`. */
function collectionUrl(slug: string): string {
  return `${siteBaseUrl()}/${slug}`;
}

/** Absolute URL for a product detail page: `{base}/product/{productSlug}`. */
function productUrl(slug: string): string {
  return `${siteBaseUrl()}/product/${slug}`;
}

/**
 * A price is considered "defined" for structured data only when it is a finite
 * number greater than zero. Zero / NaN / negative values are treated as "no
 * price" so the Offer schema omits the field rather than emitting an empty or
 * zero price (Req 10.3).
 */
function hasDefinedPrice(price: number): boolean {
  return Number.isFinite(price) && price > 0;
}

// ---------------------------------------------------------------------------
// JSON-LD shapes
// ---------------------------------------------------------------------------

/** schema.org Offer JSON-LD. `price` is omitted entirely when undefined. */
export interface OfferJsonLd {
  "@context": "https://schema.org";
  "@type": "Offer";
  name: string;
  sku: string;
  priceCurrency: "INR";
  availability: "https://schema.org/InStock";
  itemCondition: "https://schema.org/NewCondition";
  price?: number;
}

/** A single ordered entry within an ItemList. */
export interface ListItemJsonLd {
  "@type": "ListItem";
  position: number;
  url: string;
  name: string;
}

/** schema.org ItemList JSON-LD. The element list may be empty. */
export interface ItemListJsonLd {
  "@context": "https://schema.org";
  "@type": "ItemList";
  name: string;
  numberOfItems: number;
  itemListElement: ListItemJsonLd[];
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

/**
 * Build a public page title using the fixed template (Req 10.1, Property 24):
 * "{Page} | Neon Visuals Catalog - Premium Corporate Gifting".
 *
 * @param page the human-readable name of the rendered page
 */
export function pageTitle(page: string): string {
  return `${page} | ${TITLE_SUFFIX}`;
}

/**
 * Build the Offer JSON-LD for a product detail page (Req 10.2, 10.3,
 * Property 25). `priceCurrency` is always "INR". The `price` field is included
 * (as a number) only when the product has a defined price (> 0); when no price
 * is defined the field is omitted entirely rather than emitted as empty or zero.
 */
export function productOfferJsonLd(product: Product): OfferJsonLd {
  const offer: OfferJsonLd = {
    "@context": "https://schema.org",
    "@type": "Offer",
    name: product.name,
    sku: product.sku,
    priceCurrency: "INR",
    availability: "https://schema.org/InStock",
    itemCondition: "https://schema.org/NewCondition",
  };

  if (hasDefinedPrice(product.price)) {
    offer.price = product.price;
  }

  return offer;
}

/**
 * Build the ItemList JSON-LD for a collection page (Req 10.4, 10.5,
 * Property 26). The items are exactly the collection's active products in
 * display order (ascending `sortOrder`, ties broken by ascending `sku`). When
 * the collection has no active products the item list is empty.
 *
 * @param collection the collection being rendered
 * @param products any set of products; non-members and inactive products are
 *   filtered out before ordering
 */
export function collectionItemListJsonLd(
  collection: Collection,
  products: Product[],
): ItemListJsonLd {
  const members = orderForDisplay(
    productsForCollection(products, collection.code),
  );

  const itemListElement: ListItemJsonLd[] = members.map((product, index) => ({
    "@type": "ListItem",
    position: index + 1,
    url: productUrl(product.slug),
    name: product.name,
  }));

  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: collection.name,
    numberOfItems: itemListElement.length,
    itemListElement,
  };
}

/**
 * Build the full set of sitemap URLs (Req 10.6, Property 27): the homepage,
 * every one of the 11 collection pages, and every active product detail page.
 * No `/admin` route is ever included (none are generated here). URLs are
 * absolute, built from the configured site base URL.
 *
 * @param products any set of products; only active products contribute a
 *   product detail URL
 */
export function buildSitemapUrls(products: Product[]): string[] {
  const urls: string[] = [homeUrl()];

  for (const collection of COLLECTIONS) {
    urls.push(collectionUrl(collection.slug));
  }

  for (const product of products) {
    if (product.isActive) {
      urls.push(productUrl(product.slug));
    }
  }

  return urls;
}

/**
 * Resolve the single Open Graph image for a public page (Req 10.8, 10.9,
 * Property 28). When a product is supplied and it has a hero (primary) image,
 * that image is used; otherwise the default Open Graph image is returned. The
 * function always returns exactly one image URL, so every public page exposes
 * exactly one Open Graph image.
 *
 * @param product the product whose hero image to use, when on a product page;
 *   omit (or pass null) for homepage / collection pages
 */
export function ogImageFor(product?: Product | null): string {
  const hero = product?.imageUrl;
  if (typeof hero === "string" && hero.trim().length > 0) {
    return hero;
  }
  return `${siteBaseUrl()}${DEFAULT_OG_IMAGE_PATH}`;
}
