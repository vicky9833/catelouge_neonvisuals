"use client";

// ImageUploader - client image management for a product (Req 9.2, 9.4, 9.5,
// 9.6, 9.7, 9.10).
//
// Behaviour:
//   • Drag-and-drop or file-input upload to `POST /api/upload` (multipart
//     `sku` + `file`), one request per file (Req 9.2).
//   • Client-side guards mirror the server contract using the pure helpers in
//     `@/lib/images`: supported MIME type + ≤5 MB (Req 9.5), and the
//     5-images-per-SKU limit (Req 9.4). Files that fail are reported and never
//     sent.
//   • Lists the current images in stored order; the first is the primary image
//     (Req 9.6) and is badged as such. Remaining images are gallery images.
//   • Each image has a delete control with confirmation; deletion calls
//     `DELETE /api/upload` and the server promotes the next image to primary
//     (Req 9.7, 9.8) - we re-render from the returned ordered list.
//   • When the product has no images, renders the navy/gold "NV" placeholder
//     with the product name (Req 9.10).
//
// Same-origin fetches send the `nv_admin_session` cookie automatically.
import * as React from "react";
import { ImageIcon, Loader2, Trash2, UploadCloud } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  MAX_IMAGES,
  MAX_IMAGE_BYTES,
  SUPPORTED_IMAGE_TYPES,
  canAddImage,
  validateImageFile,
} from "@/lib/images";
import { cn } from "@/lib/utils";

export interface ImageUploaderProps {
  /** The product SKU images are stored under (`{SKU}/` path convention). */
  sku: string;
  /** Product name, shown inside the placeholder when there are no images. */
  productName: string;
  /** Current ordered image list (primary first). */
  initialImages: string[];
  /** Notifies the parent when the image list changes (upload/delete). */
  onImagesChange?: (images: string[]) => void;
}

/** Shape of the upload/delete JSON responses from `/api/upload`. */
interface UploadResponse {
  imageUrlPrimary?: string | null;
  galleryImages?: string[];
  error?: string;
}

/** Reconstruct the ordered image list (primary first) from an API response. */
function imagesFromResponse(data: UploadResponse): string[] {
  const list: string[] = [];
  if (data.imageUrlPrimary) list.push(data.imageUrlPrimary);
  for (const g of data.galleryImages ?? []) list.push(g);
  return list;
}

const ACCEPT = SUPPORTED_IMAGE_TYPES.join(",");
const MAX_MB = Math.round(MAX_IMAGE_BYTES / (1024 * 1024));

export function ImageUploader({
  sku,
  productName,
  initialImages,
  onImagesChange,
}: ImageUploaderProps) {
  const [images, setImages] = React.useState<string[]>(initialImages);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [dragActive, setDragActive] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const apply = React.useCallback(
    (next: string[]) => {
      setImages(next);
      onImagesChange?.(next);
    },
    [onImagesChange],
  );

  /** Validate and upload a list of selected files sequentially (Req 9.2–9.5). */
  const uploadFiles = React.useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setError(null);

      // Work against a running count so the 5-image limit is enforced across
      // a multi-file selection too (Req 9.4).
      let current = images;

      for (const file of files) {
        if (!canAddImage(current.length)) {
          setError(`The ${MAX_IMAGES}-image limit for this product has been reached.`);
          break;
        }

        const validation = validateImageFile(file.type, file.size);
        if (!validation.ok) {
          setError(
            validation.reason === "too-large"
              ? `"${file.name}" exceeds the ${MAX_MB} MB size limit.`
              : `"${file.name}" is not a supported image type (JPEG, PNG, WebP, AVIF).`,
          );
          continue;
        }

        setBusy(true);
        try {
          const form = new FormData();
          form.append("sku", sku);
          form.append("file", file);

          const res = await fetch("/api/upload", { method: "POST", body: form });
          const data = (await res.json().catch(() => ({}))) as UploadResponse;

          if (!res.ok) {
            setError(data.error ?? `Upload of "${file.name}" did not complete.`);
            continue;
          }

          current = imagesFromResponse(data);
          apply(current);
        } catch {
          setError(`Unable to upload "${file.name}". Please try again.`);
        } finally {
          setBusy(false);
        }
      }
    },
    [apply, images, sku],
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    void uploadFiles(files);
    // Reset so selecting the same file again re-triggers change.
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const files = event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    void uploadFiles(files);
  };

  /** Delete one image by URL; the server re-designates the primary (Req 9.7, 9.8). */
  const deleteImage = async (imageUrl: string) => {
    setError(null);
    setConfirmDelete(null);
    setBusy(true);
    try {
      const res = await fetch("/api/upload", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku, imageUrl }),
      });
      const data = (await res.json().catch(() => ({}))) as UploadResponse;
      if (!res.ok) {
        setError(data.error ?? "Failed to delete the image.");
        return;
      }
      apply(imagesFromResponse(data));
    } catch {
      setError("Unable to delete the image. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const atLimit = !canAddImage(images.length);

  return (
    <div className="flex flex-col gap-4">
      {/* Upload dropzone (hidden when the 5-image limit is reached). */}
      {!atLimit && (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload product images"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors",
            dragActive
              ? "border-[#C4A35A] bg-[#F5F0E8]"
              : "border-[#EDE9E3] bg-[#FAFAF8] hover:border-[#C4A35A]",
          )}
        >
          {busy ? (
            <Loader2 className="size-6 animate-spin text-[#C4A35A]" />
          ) : (
            <UploadCloud className="size-6 text-[#C4A35A]" />
          )}
          <p className="text-sm font-medium text-[#1A1A2E]">
            Drag &amp; drop images here, or click to browse
          </p>
          <p className="text-xs text-[#1A1A2E]/60">
            JPEG, PNG, WebP or AVIF · up to {MAX_MB} MB · {images.length}/{MAX_IMAGES} used
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            className="hidden"
            onChange={handleInputChange}
          />
        </div>
      )}

      {atLimit && (
        <p className="rounded-md border border-[#EDE9E3] bg-[#F5F0E8] px-3 py-2 text-xs text-[#1A1A2E]/70">
          The {MAX_IMAGES}-image limit has been reached. Delete an image to add another.
        </p>
      )}

      {error && (
        <p
          role="alert"
          aria-live="polite"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {/* Current images, or the navy/gold "NV" placeholder when none (Req 9.10). */}
      {images.length === 0 ? (
        <div
          className="flex aspect-4/3 w-full max-w-xs flex-col items-center justify-center gap-2 rounded-lg bg-[#1A1A2E] text-center"
          aria-label={`No images for ${productName}`}
        >
          <span className="font-(--font-space-grotesk) text-4xl tracking-tight text-[#C4A35A]">
            NV
          </span>
          <span className="px-3 text-xs text-white/70">{productName}</span>
          <span className="mt-1 inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-white/40">
            <ImageIcon className="size-3" /> No images yet
          </span>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {images.map((url, index) => (
            <li
              key={url}
              className="group relative overflow-hidden rounded-lg border border-[#EDE9E3] bg-white"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`${productName} image ${index + 1}`}
                className="aspect-square w-full object-cover"
              />
              {index === 0 && (
                <span className="absolute left-1.5 top-1.5 rounded-full bg-[#C4A35A] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1A1A2E]">
                  Primary
                </span>
              )}

              {confirmDelete === url ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1A1A2E]/85 p-2 text-center">
                  <p className="text-xs text-white">Delete this image?</p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => void deleteImage(url)}
                    >
                      Delete
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      onClick={() => setConfirmDelete(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label={`Delete image ${index + 1}`}
                  disabled={busy}
                  onClick={() => setConfirmDelete(url)}
                  className="absolute right-1.5 top-1.5 inline-flex size-7 items-center justify-center rounded-md bg-white/90 text-destructive opacity-0 shadow-sm transition-opacity hover:bg-white group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default ImageUploader;
