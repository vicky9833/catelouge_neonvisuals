// ProductDetail - two-column product detail layout (Req 3.2–3.11).
//
// Server component composing the detail page. On desktop the image gallery
// occupies ~55% on the left and the product info ~45% on the right; on mobile
// the two stack (image on top, info below).
//
// LEFT  : ProductGallery (cream container, 3/4 object-contain primary image,
//         thumbnail strip, brand placeholder when no images).
// RIGHT : breadcrumb → collection badge → name (H1) → tagline → divider →
//         price (₹ + per-unit note + volume pricing table) → divider →
//         description → divider → personalisation → divider → details
//         (materials / lead time / MOQ, omitting undefined) → CTA section
//         (full-width navy WhatsApp button + Call + Email + reassurance note).
//
// Below the fold: "You might also like" - up to 4 related ProductCards from the
// same collection, omitted entirely when there are none.
//
// Field omission is driven by the pure `projectDetailFields` helper so the set
// of rendered detail fields equals exactly the set of defined fields (Req 3.5).
import Link from "next/link";
import { Mail, Phone } from "lucide-react";

import { BulkPricingNote } from "@/components/catalog/BulkPricingNote";
import { EnquiryButton } from "@/components/catalog/EnquiryButton";
import { PersonalisationInfo } from "@/components/catalog/PersonalisationInfo";
import { ProductCard } from "@/components/catalog/ProductCard";
import { ProductGallery } from "@/components/catalog/ProductGallery";
import { Badge } from "@/components/ui/badge";
import { buildGallery, projectDetailFields } from "@/lib/catalog";
import { getCollectionByCode } from "@/lib/collections";
import type { Product } from "@/lib/products";
import { cn, formatINR } from "@/lib/utils";

const PHONE_DISPLAY = "+91 9019409590";
const PHONE_E164 = "919019409590";
const EMAIL = "contact@neonvisuals.com";

export interface ProductDetailProps {
  product: Product;
  /** Up to 4 related products from the same collection (Req 3.9, 3.10). */
  related: Product[];
}

/** Thin brand-toned horizontal divider used between info sections. */
function Divider({ className }: { className?: string }) {
  return <hr className={cn("border-t border-[#EDE9E3]", className)} />;
}

/** One row in the details list. */
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <dt className="text-sm text-body/60">{label}</dt>
      <dd className="text-right text-sm font-medium text-navy">{value}</dd>
    </div>
  );
}

export function ProductDetail({ product, related }: ProductDetailProps) {
  // Ordered gallery: primary image first, then gallery images (Req 3.2, 3.3).
  const images = buildGallery(product.imageUrl, product.galleryImages);

  // Only the defined optional fields are present on this object (Req 3.5).
  const fields = projectDetailFields(product);

  // Breadcrumb collection link (falls back to no link if code is unknown).
  const collection = getCollectionByCode(product.collectionCode);

  // Details rows, built only from defined fields (Req 3.5).
  const details: { label: string; value: string }[] = [];
  if (fields.materials !== undefined) {
    details.push({ label: "Materials", value: fields.materials });
  }
  if (fields.dimensions !== undefined) {
    details.push({ label: "Dimensions", value: fields.dimensions });
  }
  if (fields.weight !== undefined) {
    details.push({ label: "Weight", value: fields.weight });
  }
  if (fields.leadTime !== undefined) {
    details.push({
      label: "Lead time",
      value: `${fields.leadTime} business ${fields.leadTime === 1 ? "day" : "days"}`,
    });
  }
  if (fields.moq !== undefined) {
    details.push({
      label: "Minimum order",
      value: `${fields.moq} ${fields.moq === 1 ? "unit" : "units"}`,
    });
  }

  const hasPersonalisation = fields.personalisation !== undefined;

  return (
    <article className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[55fr_45fr]">
        {/* LEFT - gallery (~55% on desktop). */}
        <ProductGallery images={images} productName={product.name} />

        {/* RIGHT - product info (~45% on desktop). */}
        <div className="flex flex-col gap-5">
          {/* Breadcrumb: Home > Collection > Product. */}
          <nav aria-label="Breadcrumb" className="text-sm text-body/60">
            <ol className="flex flex-wrap items-center gap-1.5">
              <li>
                <Link href="/" className="transition-colors hover:text-gold">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">›</li>
              <li>
                {collection ? (
                  <Link
                    href={`/${collection.slug}`}
                    className="transition-colors hover:text-gold"
                  >
                    {product.collectionName}
                  </Link>
                ) : (
                  product.collectionName
                )}
              </li>
              <li aria-hidden="true">›</li>
              <li className="text-navy" aria-current="page">
                {product.name}
              </li>
            </ol>
          </nav>

          {/* Collection badge pill. */}
          <Badge
            variant="outline"
            className="w-fit border-[#EDE9E3] text-xs text-body/60"
          >
            {product.collectionName}
          </Badge>

          {/* Name + tagline. */}
          <div className="space-y-2">
            <h1 className="text-3xl font-bold leading-tight text-navy">
              {product.name}
            </h1>
            {fields.tagline !== undefined && (
              <p className="text-lg italic text-body/60">{fields.tagline}</p>
            )}
          </div>

          <Divider />

          {/* Price + per-unit note + volume pricing table. */}
          <div className="space-y-3">
            <div>
              <span className="font-numeric text-3xl font-bold text-gold">
                {formatINR(product.price, 0)}
              </span>
              <p className="text-sm text-body/60">per unit · GST additional</p>
            </div>
            <BulkPricingNote product={product} />
          </div>

          {/* Description. */}
          {fields.description !== undefined && (
            <>
              <Divider />
              <p className="leading-relaxed text-body/80">
                {fields.description}
              </p>
            </>
          )}

          {/* Personalisation (Req 3.8). */}
          {hasPersonalisation && fields.personalisation && (
            <>
              <Divider />
              <PersonalisationInfo
                types={fields.personalisation.types}
                basePrice={fields.personalisation.basePrice}
                premiumPrice={fields.personalisation.premiumPrice}
                description={fields.personalisation.description}
              />
            </>
          )}

          {/* Details - only defined fields appear (Req 3.4, 3.5). */}
          {details.length > 0 && (
            <>
              <Divider />
              <section className="space-y-1">
                <h2 className="text-lg font-semibold text-navy">Details</h2>
                <dl>
                  {details.map((detail) => (
                    <DetailRow
                      key={detail.label}
                      label={detail.label}
                      value={detail.value}
                    />
                  ))}
                </dl>
              </section>
            </>
          )}

          <Divider />

          {/* CTA section (Req 3.11). The WhatsApp button omits itself when the
              product is missing name/SKU/collection/price. */}
          <div className="space-y-3">
            <EnquiryButton
              variant="product"
              product={product}
              tone="navy"
              className="h-auto w-full rounded-xl py-4 text-base"
            />

            <div className="grid grid-cols-2 gap-3">
              <a
                href={`tel:+${PHONE_E164}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#EDE9E3] px-4 py-2.5 text-sm font-medium text-navy transition-colors hover:border-gold hover:text-gold"
              >
                <Phone className="size-4" aria-hidden="true" />
                Call: {PHONE_DISPLAY}
              </a>
              <a
                href={`mailto:${EMAIL}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#EDE9E3] px-4 py-2.5 text-sm font-medium text-navy transition-colors hover:border-gold hover:text-gold"
              >
                <Mail className="size-4" aria-hidden="true" />
                Email Us
              </a>
            </div>

            <p className="text-sm text-body/60">
              ✓ Free sample for 25+ orders · ✓ Custom quote in 2 hours
            </p>
          </div>
        </div>
      </div>

      {/* Related products (Req 3.9, 3.10) - omitted entirely when empty. */}
      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-6 text-2xl font-bold text-navy">
            You might also like
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

export default ProductDetail;
