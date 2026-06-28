// Sitemap (Req 10.6) - includes the homepage, every collection page, and every
// active product detail page, and excludes all /admin routes.
//
// Active products are gathered through the RLS-bound public data layer (which
// only returns is_active = true rows), then the absolute URL list is built by
// the pure `buildSitemapUrls` helper. No /admin route is ever emitted.
import type { MetadataRoute } from "next";

import { COLLECTIONS } from "@/lib/collections";
import { getActiveProductsByCollection } from "@/lib/products";
import { buildSitemapUrls, siteBaseUrl } from "@/lib/seo";

// Refresh the sitemap on the same ISR cadence as the catalog pages (Req 11.3).
export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Gather all active products across the 11 collections (active-only via RLS).
  const perCollection = await Promise.all(
    COLLECTIONS.map((collection) =>
      getActiveProductsByCollection(collection.code),
    ),
  );
  const activeProducts = perCollection.flat();

  const lastModified = new Date();

  // buildSitemapUrls: home + all collections + active product pages, no /admin.
  // The All Products page (/products) is added alongside; /admin stays excluded.
  const urls = [...buildSitemapUrls(activeProducts), `${siteBaseUrl()}/products`];

  return urls.map((url) => ({
    url,
    lastModified,
  }));
}
