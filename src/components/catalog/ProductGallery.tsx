"use client";

// ProductGallery - client component (Req 3.2, 3.3, 9.10).
//
// Renders a product's images as a large primary image inside a cream container
// (aspect 3/4, object-contain, rounded-2xl) with an optional thumbnail strip
// below. Clicking a thumbnail swaps the active primary image; the active
// thumbnail carries a 2px gold border. A single image shows no thumbnails.
// When `images` is empty the gallery renders the brand placeholder instead -
// a navy (#1A1A2E) background with a gold (#C4A35A) "NV" monogram and the
// product name (Req 9.10).
//
// Images are served through Next.js `next/image` with object-contain so the
// full product is always visible and never cropped (never object-cover).
import * as React from "react";
import Image from "next/image";

import { cn } from "@/lib/utils";

const CREAM = "#F5F0E8";

export interface ProductGalleryProps {
  /** Ordered image URLs (primary first). Empty → placeholder is shown. */
  images: string[];
  /** Product name, used for alt text and the placeholder caption. */
  productName: string;
  className?: string;
}

/** Brand placeholder shown when a product has no stored images (Req 9.10). */
function GalleryPlaceholder({ productName }: { productName: string }) {
  return (
    <div
      role="img"
      aria-label={`${productName} - image coming soon`}
      className="flex aspect-3/4 w-full flex-col items-center justify-center rounded-2xl bg-[#1A1A2E] p-6 text-center"
    >
      <span
        aria-hidden="true"
        className="font-numeric text-6xl font-bold tracking-widest text-[#C4A35A]"
      >
        NV
      </span>
      <span className="mt-4 px-4 text-sm text-[#FAFAF8]/80">{productName}</span>
    </div>
  );
}

export function ProductGallery({
  images,
  productName,
  className,
}: ProductGalleryProps) {
  const [activeIndex, setActiveIndex] = React.useState(0);

  // Keep the active index valid if the image list changes between renders.
  const safeIndex = activeIndex < images.length ? activeIndex : 0;

  if (images.length === 0) {
    return (
      <div className={className}>
        <GalleryPlaceholder productName={productName} />
      </div>
    );
  }

  const activeImage = images[safeIndex];

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Primary image - cream container, 3/4, object-contain, ~16px padding. */}
      <div className="rounded-2xl bg-[#F5F0E8] p-4">
        <div className="relative aspect-3/4 w-full">
          <Image
            src={activeImage}
            alt={`${productName} - image ${safeIndex + 1} of ${images.length}`}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 55vw"
            className="object-contain"
          />
        </div>
      </div>

      {/* Thumbnail strip - only when there is more than one image. */}
      {images.length > 1 && (
        <ul
          className="flex flex-wrap gap-2"
          aria-label="Product image thumbnails"
        >
          {images.map((image, index) => {
            const isActive = index === safeIndex;
            return (
              <li key={`${image}-${index}`}>
                <button
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`View image ${index + 1} of ${images.length}`}
                  aria-current={isActive}
                  style={{ backgroundColor: CREAM }}
                  className={cn(
                    "relative h-16 w-16 overflow-hidden rounded-lg border-2 p-1.5 transition-colors",
                    isActive
                      ? "border-[#C4A35A]"
                      : "border-transparent hover:border-[#C4A35A]/50",
                  )}
                >
                  <span className="relative block h-full w-full">
                    <Image
                      src={image}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-contain"
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default ProductGallery;
