// Collection page (Req 2) - Server Component rendered with ISR (Req 11.3) and
// statically generated for all 11 collections via generateStaticParams.
//
// Renders the collection hero, a collection-level WhatsApp enquiry, and the
// CollectionBrowser (search / sort / tags, default Newest, empty state). Only
// active members are shown (active-only enforced by RLS in the data layer).
//
// SEO (Req 10.1, 10.4, 10.5, 10.9): page title via the shared template, an
// ItemList JSON-LD listing the active products in display order (empty list
// allowed), and exactly one (default) Open Graph image.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CollectionBrowser } from "@/components/catalog/CollectionBrowser";
import { CollectionHero } from "@/components/catalog/CollectionHero";
import { EnquiryButton } from "@/components/catalog/EnquiryButton";
import { COLLECTIONS, getCollectionBySlug } from "@/lib/collections";
import { getActiveProductsByCollection } from "@/lib/products";
import {
  collectionItemListJsonLd,
  ogImageFor,
  pageTitle,
  siteBaseUrl,
} from "@/lib/seo";

// ISR: regenerate each collection page at most every 5 minutes (Req 11.3).
export const revalidate = 300;

// Allow slugs not pre-rendered at build time to be rendered on demand (ISR),
// so the build never depends on DB state for static param generation.
export const dynamicParams = true;

interface CollectionPageProps {
  params: Promise<{ collection: string }>;
}

// Pre-render a static page for each of the 11 collections (A–K). Static and
// DB-independent, but wrapped defensively so static generation never throws.
export function generateStaticParams(): { collection: string }[] {
  try {
    return COLLECTIONS.map((collection) => ({ collection: collection.slug }));
  } catch (error) {
    console.warn(
      `[collection] generateStaticParams failed; returning []: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return [];
  }
}

export async function generateMetadata({
  params,
}: CollectionPageProps): Promise<Metadata> {
  const { collection: slug } = await params;
  const collection = getCollectionBySlug(slug);

  if (!collection) {
    return { title: "Collection not found" };
  }

  const url = `${siteBaseUrl()}/${collection.slug}`;
  const description = `Explore the ${collection.name} collection - premium personalised corporate gifts with single-unit and bulk pricing.`;

  return {
    title: collection.name,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: pageTitle(collection.name),
      description,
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

export default async function CollectionPage({ params }: CollectionPageProps) {
  const { collection: slug } = await params;
  const collection = getCollectionBySlug(slug);

  // Unknown slug → 404 (defensive; generateStaticParams only emits valid ones).
  if (!collection) {
    notFound();
  }

  const products = await getActiveProductsByCollection(collection.code);
  const tags = collectTags(products);

  const prices = products.map((product) => product.price);
  const lowestPrice = prices.length > 0 ? Math.min(...prices) : null;
  const highestPrice = prices.length > 0 ? Math.max(...prices) : null;

  // ItemList JSON-LD: active products in display order (empty list allowed).
  const itemList = collectionItemListJsonLd(collection, products);

  return (
    <div className="flex flex-col">
      <script
        type="application/ld+json"
        // JSON-LD is trusted, server-generated structured data (Req 10.4).
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemList) }}
      />

      <CollectionHero
        collection={collection}
        productCount={products.length}
        lowestPrice={lowestPrice}
        highestPrice={highestPrice}
      />

      {/* Sort bar (FilterBar) + product grid + empty state (Req 2.3–2.8). */}
      <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <CollectionBrowser products={products} tags={tags} />
      </section>

      {/* Bottom CTA - curated selection help (Req 2.9). */}
      <section className="mx-auto mb-12 w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 rounded-2xl border border-[#EDE9E3] bg-cream p-8 text-center sm:p-10">
          <h2 className="text-xl font-bold text-navy md:text-2xl">
            Need help choosing?
          </h2>
          <p className="mx-auto max-w-xl text-body/70">
            Our team will curate the perfect selection.
          </p>
          <div className="flex justify-center">
            <EnquiryButton
              variant="collection"
              collectionName={collection.name}
            >
              Enquire About This Collection →
            </EnquiryButton>
          </div>
        </div>
      </section>
    </div>
  );
}
