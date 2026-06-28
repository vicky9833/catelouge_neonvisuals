// Product detail page (Req 3) - Server Component rendered with ISR (Req 11.3)
// and statically generated for every active product via generateStaticParams.
//
// Fetches the active product by slug (active-only enforced by RLS); a missing
// or inactive product triggers notFound() (Req 3.12). Composes the detail
// layout via ProductDetail and renders related products (≤4).
//
// SEO (Req 10.1, 10.2, 10.3, 10.8, 10.9): page title via the shared template,
// an Offer JSON-LD with priceCurrency "INR" (price omitted when undefined),
// and an Open Graph image set to the product hero (default when none).
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProductDetail } from "@/components/catalog/ProductDetail";
import { COLLECTIONS } from "@/lib/collections";
import {
  getActiveProductBySlug,
  getActiveProductsByCollection,
  getRelatedProducts,
} from "@/lib/products";
import {
  ogImageFor,
  pageTitle,
  productOfferJsonLd,
  siteBaseUrl,
} from "@/lib/seo";

// ISR: regenerate each product page at most every 5 minutes (Req 11.3).
export const revalidate = 300;

// Allow product slugs not pre-rendered at build time to be rendered on demand
// (ISR), so the build never depends on DB state for static param generation.
export const dynamicParams = true;

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

// Pre-render a static page for every active product across all 11 collections.
// Wrapped defensively: if the DB is unprovisioned/unreachable at build time,
// return [] so static generation succeeds and pages render on demand via ISR.
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  try {
    const perCollection = await Promise.all(
      COLLECTIONS.map((collection) =>
        getActiveProductsByCollection(collection.code),
      ),
    );
    return perCollection.flat().map((product) => ({ slug: product.slug }));
  } catch (error) {
    console.warn(
      `[product] generateStaticParams failed; returning []: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return [];
  }
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getActiveProductBySlug(slug);

  if (!product) {
    return { title: "Product not found" };
  }

  const url = `${siteBaseUrl()}/product/${product.slug}`;
  const description =
    product.metaDescription ??
    product.tagline ??
    product.description ??
    `${product.name} - a premium personalised corporate gift from Neon Visuals.`;
  const title = product.metaTitle ?? product.name;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: pageTitle(title),
      description,
      url,
      // Req 10.8 / 10.9: hero image when present, default otherwise (exactly one).
      images: [{ url: ogImageFor(product) }],
      type: "website",
    },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await getActiveProductBySlug(slug);

  // Inactive or nonexistent product → not-found response (Req 3.12).
  if (!product) {
    notFound();
  }

  const related = await getRelatedProducts(product, 4);

  // Offer JSON-LD: priceCurrency "INR"; price omitted when undefined (Req 10.2, 10.3).
  const offer = productOfferJsonLd(product);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(offer) }}
      />
      <ProductDetail product={product} related={related} />
    </>
  );
}
