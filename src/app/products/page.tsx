// All Products page (Req 2) - Server Component rendered with ISR (Req 11.3).
//
// Loads every active product across all 11 collections (active-only enforced
// by RLS in the data layer), shows a compact navy hero with a breadcrumb, and
// hands the full catalogue to the CollectionBrowser client component so the
// search / sort / tag filters and the 2/3/4-col grid work across everything.
//
// SEO (Req 10.1, 10.9): page title via the shared template, a canonical URL,
// and exactly one (default) Open Graph image.
import type { Metadata } from "next";
import Link from "next/link";

import { CollectionBrowser } from "@/components/catalog/CollectionBrowser";
import { getAllActiveProducts } from "@/lib/products";
import { ogImageFor, pageTitle, siteBaseUrl } from "@/lib/seo";

// ISR: regenerate the All Products page at most every 5 minutes (Req 11.3).
export const revalidate = 300;

const PAGE_DESCRIPTION =
  "Browse the full Neon Visuals catalogue - premium personalised corporate gifts with single-unit and bulk pricing.";

export async function generateMetadata(): Promise<Metadata> {
  const url = `${siteBaseUrl()}/products`;

  return {
    title: pageTitle("All Products"),
    description: PAGE_DESCRIPTION,
    alternates: { canonical: url },
    openGraph: {
      title: pageTitle("All Products"),
      description: PAGE_DESCRIPTION,
      url,
      images: [{ url: ogImageFor() }],
      type: "website",
    },
  };
}

/** Collect the distinct tags across a set of products, in first-seen order. */
function collectTags(products: { tags: string[] }[]): string[] {
  const seen = new Set<string>();
  for (const product of products) {
    for (const tag of product.tags) {
      seen.add(tag);
    }
  }
  return [...seen];
}

export default async function AllProductsPage() {
  const products = await getAllActiveProducts();
  const tags = collectTags(products);

  return (
    <div className="flex flex-col">
      {/* Compact navy hero with breadcrumb. */}
      <section className="bg-navy text-warm-white">
        <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <nav aria-label="Breadcrumb" className="text-sm text-warm-white/70">
            <ol className="flex items-center gap-2">
              <li>
                <Link href="/" className="transition-colors hover:text-gold">
                  Home
                </Link>
              </li>
              <li aria-hidden="true" className="text-warm-white/40">
                /
              </li>
              <li aria-current="page" className="text-warm-white/90">
                All Products
              </li>
            </ol>
          </nav>

          <h1 className="mt-4 text-3xl font-bold tracking-tight md:text-4xl">
            All Products
          </h1>
          <p className="mt-2 max-w-2xl text-warm-white/75">
            {PAGE_DESCRIPTION}
          </p>
          {products.length > 0 && (
            <p className="mt-3 text-sm font-medium text-gold">
              {products.length} {products.length === 1 ? "product" : "products"}
            </p>
          )}
        </div>
      </section>

      {/* Filter bar (search / sort / tags) + responsive product grid. */}
      <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <CollectionBrowser products={products} tags={tags} />
      </section>
    </div>
  );
}
