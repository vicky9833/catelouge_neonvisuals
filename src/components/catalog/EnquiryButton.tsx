"use client";

// EnquiryButton - client component (Req 1.8, 5.1–5.6).
//
// Builds a WhatsApp deep link via `buildWhatsAppUrl` and opens it in a NEW
// browser tab. When the product enquiry is missing any required field
// (name / SKU / collection name / single-unit price) `buildWhatsAppUrl`
// returns `null` and the button is OMITTED entirely (Req 5.6). Opening the
// link uses `window.open(..., "_blank")` so a failure to open never navigates
// the visitor away from the current page (Req 1.8) - there is no cart,
// checkout, or payment (Req 5.5).
import * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  buildWhatsAppUrl,
  type EnquiryVariant,
} from "@/lib/utils";
import type { Product } from "@/lib/products";

/** Visual tone of the CTA. `gold` is the historical default; `navy` is used
 * for the full-width product detail call-to-action (Req 3.11). */
export type EnquiryButtonTone = "gold" | "navy";

export interface EnquiryButtonProps {
  /** Which enquiry message template to build (Req 5.1, 5.2, 5.3). */
  variant: EnquiryVariant;
  /** The product for a `product` enquiry; ignored for other variants. */
  product?: Product | null;
  /** The collection name for a `collection` enquiry. */
  collectionName?: string | null;
  /** CTA colour tone. Defaults to `gold` for backward compatibility. */
  tone?: EnquiryButtonTone;
  /** Optional custom label; sensible per-variant defaults are used otherwise. */
  children?: React.ReactNode;
  /** Extra classes merged onto the CTA styling. */
  className?: string;
}

const DEFAULT_LABELS: Record<EnquiryVariant, string> = {
  product: "Enquire on WhatsApp",
  collection: "Enquire about this collection",
  general: "Chat with us on WhatsApp",
};

/** Tone-specific call-to-action styling. */
const TONE_CLASSES: Record<EnquiryButtonTone, string> = {
  gold:
    "bg-[#C4A35A] text-[#1A1A2E] font-semibold hover:bg-[#b08f47] " +
    "focus-visible:ring-[#C4A35A]/50",
  navy:
    "bg-[#1A1A2E] text-white font-semibold hover:bg-[#1A1A2E]/90 " +
    "focus-visible:ring-[#1A1A2E]/50",
};

export function EnquiryButton({
  variant,
  product,
  collectionName,
  tone = "gold",
  children,
  className,
}: EnquiryButtonProps) {
  // Build the link once per render. For a `product` enquiry this returns null
  // when any required field is missing, which causes the button to be omitted.
  const href = React.useMemo(() => {
    if (variant === "product") {
      if (!product) {
        return null;
      }
      return buildWhatsAppUrl("product", {
        product: {
          name: product.name,
          sku: product.sku,
          collectionName: product.collectionName,
          price: product.price,
        },
      });
    }
    if (variant === "collection") {
      return buildWhatsAppUrl("collection", { collectionName });
    }
    return buildWhatsAppUrl("general");
  }, [variant, product, collectionName]);

  // Req 5.6: omit the enquiry action entirely when no link could be built.
  if (!href) {
    return null;
  }

  const openWhatsApp = () => {
    // Open in a NEW tab with noopener/noreferrer. window.open returning null
    // (blocked/failed) is a no-op, so the current page state is preserved and
    // the visitor is never navigated away (Req 1.8).
    window.open(href, "_blank", "noopener,noreferrer");
  };

  return (
    <Button
      type="button"
      onClick={openWhatsApp}
      className={cn(TONE_CLASSES[tone], className)}
    >
      {children ?? DEFAULT_LABELS[variant]}
    </Button>
  );
}

export default EnquiryButton;
