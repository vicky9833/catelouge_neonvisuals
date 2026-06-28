// Pure image-list helpers (Req 9.3, 9.4, 9.5, 9.8).
//
// This module holds framework-free, side-effect-free functions that decide
// whether an image upload is allowed and transform in-memory image lists. It
// performs NO Supabase Storage I/O - the storage handler (task 18) composes
// these helpers with the actual upload/delete calls. Keeping the logic pure
// makes it cheap to cover with property-based tests (design properties 21–23).

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum number of images allowed per Product SKU (Req 9.3, 9.4). */
export const MAX_IMAGES = 5;

/** Maximum image file size in bytes: 5 MB (Req 9.5). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Supported image MIME types accepted on upload (Req 9.5). */
export const SUPPORTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export type SupportedImageType = (typeof SUPPORTED_IMAGE_TYPES)[number];

/**
 * Why an image file failed validation. `null`/absent reason means the file is
 * acceptable. Distinguishing the reason lets callers surface a precise error
 * message indicating whether the file type or size is invalid (Req 9.5).
 */
export type ImageValidationReason = "unsupported-type" | "too-large";

/** Structured result of {@link validateImageFile}. */
export interface ImageValidationResult {
  ok: boolean;
  reason?: ImageValidationReason;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Decide whether another image may be added to a SKU given the current count
 * (Req 9.3, 9.4 / design property 21). Returns `true` if and only if
 * `currentCount` is below {@link MAX_IMAGES}. Negative counts are treated
 * defensively as "can add".
 *
 * @param currentCount the number of images already stored for the SKU
 */
export function canAddImage(currentCount: number): boolean {
  return currentCount < MAX_IMAGES;
}

/**
 * Validate a candidate image file by MIME type and size (Req 9.5 / design
 * property 22). Accepts if and only if the MIME type is one of
 * {@link SUPPORTED_IMAGE_TYPES} AND the size is at most {@link MAX_IMAGE_BYTES}.
 * The type check is applied first so an unsupported type is reported even when
 * the file is also oversized.
 *
 * @param mimeType the file's reported MIME type
 * @param sizeBytes the file's size in bytes
 */
export function validateImageFile(
  mimeType: string,
  sizeBytes: number,
): ImageValidationResult {
  if (!(SUPPORTED_IMAGE_TYPES as readonly string[]).includes(mimeType)) {
    return { ok: false, reason: "unsupported-type" };
  }
  if (sizeBytes > MAX_IMAGE_BYTES) {
    return { ok: false, reason: "too-large" };
  }
  return { ok: true };
}

/**
 * Remove the image at `index`, returning a new array with the remaining images
 * in their original relative order (Req 9.8 / design property 23). Because the
 * first element is treated as the primary image, removing index 0 naturally
 * promotes the next image to primary. Out-of-range indices leave the list
 * unchanged (returned as a fresh copy).
 *
 * @param images the ordered image list (first element is primary)
 * @param index the position to remove
 */
export function removeImage(images: string[], index: number): string[] {
  if (index < 0 || index >= images.length) {
    return [...images];
  }
  return images.filter((_, i) => i !== index);
}
