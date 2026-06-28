import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge conditional class names and resolve Tailwind conflicts.
 * Used throughout the UI layer and by shadcn/ui primitives.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** The studio's WhatsApp number (international format, no "+"). */
const WHATSAPP_PHONE = "919019409590";

/** Base WhatsApp deep-link target for all enquiry variants (Req 5.1–5.3). */
const WHATSAPP_BASE_URL = `https://wa.me/${WHATSAPP_PHONE}`;

/**
 * Fixed general-enquiry message. Contains no product, SKU, collection, or
 * price values (Req 5.3).
 */
const GENERAL_ENQUIRY_MESSAGE =
  "Hi! I'd like to know more about Neon Visuals corporate gifting and your bulk pricing options.";

/** Enquiry context passed to the product variant. Fields are intentionally
 * optional/nullable so the availability guard (Req 5.6 / Property 14) can be
 * applied uniformly regardless of the caller's data completeness. */
export interface EnquiryProduct {
  name?: string | null;
  sku?: string | null;
  collectionName?: string | null;
  price?: number | null;
}

/** Supported enquiry variants (Req 5.1, 5.2, 5.3). */
export type EnquiryVariant = "product" | "collection" | "general";

/** Options accepted by {@link buildWhatsAppUrl}. */
export interface BuildWhatsAppUrlOptions {
  product?: EnquiryProduct | null;
  collectionName?: string | null;
}

/**
 * Percent-encode dynamic enquiry text so that every reserved character
 * (space, `&`, `?`, `=`, `#`, `+`, and newline among others) is safely
 * encoded before being placed in a WhatsApp deep link (Req 5.4).
 *
 * Uses `encodeURIComponent`, which encodes all of the reserved characters
 * required by Property 13 and round-trips exactly via `decodeURIComponent`.
 *
 * Pure function: deterministic, no side effects.
 *
 * Validates: Requirements 5.4 (Correctness Property 13).
 */
export function encodeEnquiryText(text: string): string {
  return encodeURIComponent(text);
}

/**
 * Format a single-unit price for embedding inside the product enquiry
 * template. The template already contains a literal "₹", so we reuse
 * {@link formatINR} (which guarantees Indian digit grouping and two fraction
 * digits) and strip its leading "₹" to avoid a double currency prefix -
 * leaving exactly one "₹" in the final message (Property 12).
 */
function formatEnquiryPrice(value: number): string {
  return formatINR(value).replace("₹", "");
}

/**
 * Build a `https://wa.me/919019409590?text=...` enquiry link for one of three
 * variants, percent-encoding all dynamic text (Req 5.1–5.4).
 *
 * - `product`: returns the templated product enquiry message
 *   "Hi! I'm interested in {name} (SKU: {sku}) from your {collection}
 *   collection. Listed at ₹{price}/unit. Can you share bulk pricing and
 *   customisation options?" with {price} in Indian number format. Returns
 *   `null` when the product is missing any of name, SKU, collection name, or
 *   single-unit price so the caller can omit the enquiry action
 *   (Req 5.6 / Property 14).
 * - `collection`: returns a message containing the collection name (Req 5.2).
 *   Returns `null` when no collection name is supplied.
 * - `general`: returns a fixed message with no product/SKU/collection/price
 *   values (Req 5.3).
 *
 * When URL-decoded, the resulting link reproduces the message template with
 * the supplied values substituted (Property 12).
 *
 * Pure function: deterministic, no side effects.
 *
 * Validates: Requirements 2.9, 3.11, 5.1, 5.2, 5.3, 5.4, 5.6
 *   (Correctness Properties 12, 13, 14).
 */
export function buildWhatsAppUrl(
  variant: EnquiryVariant,
  options: BuildWhatsAppUrlOptions = {},
): string | null {
  let message: string;

  switch (variant) {
    case "product": {
      const product = options.product;
      if (!product) {
        return null;
      }
      const { name, sku, collectionName, price } = product;
      // Availability guard: all four fields must be present (Req 5.6).
      const hasPrice =
        typeof price === "number" && !Number.isNaN(price);
      if (!name || !sku || !collectionName || !hasPrice) {
        return null;
      }
      message =
        `Hi! I'm interested in ${name} (SKU: ${sku}) from your ` +
        `${collectionName} collection. Listed at ₹${formatEnquiryPrice(price)}/unit. ` +
        `Can you share bulk pricing and customisation options?`;
      break;
    }
    case "collection": {
      const collectionName = options.collectionName;
      if (!collectionName) {
        return null;
      }
      message =
        `Hi! I'd like to know more about your ${collectionName} collection. ` +
        `Can you share pricing and customisation options?`;
      break;
    }
    case "general":
      message = GENERAL_ENQUIRY_MESSAGE;
      break;
  }

  return `${WHATSAPP_BASE_URL}?text=${encodeEnquiryText(message)}`;
}

/**
 * Format a non-negative monetary amount using the Indian digit grouping
 * system (lakh/crore): the rightmost three digits are grouped together,
 * then the remaining digits are grouped in pairs. The result is prefixed
 * with the rupee sign "₹".
 *
 * Examples:
 *   formatINR(149999) => "₹1,49,999.00"
 *   formatINR(899)    => "₹899.00"
 *
 * @param value - A non-negative amount within the allowed range
 *   (0.00 to 999,999,999.99). Stored monetary fields are exact decimals.
 * @param fractionDigits - Optional override for the number of fraction
 *   digits. Defaults to exactly 2.
 * @returns The Indian-formatted currency string prefixed with "₹".
 *
 * Pure function: deterministic, no side effects.
 *
 * Validates: Requirements 1.4, 1.7, 2.10, 3.4 (Correctness Property 1).
 */
export function formatINR(value: number, fractionDigits: number = 2): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    currencyDisplay: "symbol",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}
