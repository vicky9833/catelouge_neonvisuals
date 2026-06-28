// Admin image upload/management API (Req 9.1–9.9).
//
// Handles:
//   - POST   /api/upload → upload one image for a SKU (multipart form-data)
//   - DELETE /api/upload → delete one image for a SKU and promote primary
//
// Behaviour:
//   * Validates MIME type + size BEFORE writing any byte (Req 9.5).
//   * Enforces the 5-image-per-SKU limit (Req 9.3, 9.4).
//   * Stores objects under the `{SKU}/` path convention (Req 9.1, 9.2).
//   * On any failure, stores no partial object (Req 9.9) - a failed DB mirror
//     after a successful storage write triggers a best-effort cleanup.
//   * Mirrors the ordered image list into products.image_url (primary) +
//     products.gallery_images (Req 9.6); deleting the primary promotes the
//     next image (Req 9.8).
//
// Re-verifies the admin session server-side (Req 7.9) and uses the service-role
// Supabase client (bypasses RLS). Pure list logic reuses `@/lib/images`.
import { NextResponse, type NextRequest } from "next/server";

import { requireAdmin, unauthorized } from "@/app/api/products/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAddImage, removeImage, validateImageFile } from "@/lib/images";

export const dynamic = "force-dynamic";

/** Public storage bucket holding product images (Req 9.1, 9.11). */
const BUCKET = "catalog-images";

/** Marker used to recover the in-bucket object path from a public URL. */
const PUBLIC_URL_MARKER = `/${BUCKET}/`;

interface ProductImageRow {
  id: string;
  sku: string;
  image_url: string | null;
  gallery_images: string[] | null;
}

/** Compose the ordered image list (primary first) from a product row. */
function imagesFromRow(row: ProductImageRow): string[] {
  const list: string[] = [];
  if (row.image_url) list.push(row.image_url);
  for (const g of row.gallery_images ?? []) list.push(g);
  return list;
}

/** Split an ordered image list into the mirrored DB columns (Req 9.6). */
function mirrorColumns(images: string[]): { image_url: string | null; gallery_images: string[] } {
  return {
    image_url: images.length > 0 ? images[0] : null,
    gallery_images: images.slice(1),
  };
}

/** Recover the in-bucket object path (`{SKU}/file`) from a public URL. */
function pathFromPublicUrl(url: string): string | null {
  const idx = url.indexOf(PUBLIC_URL_MARKER);
  if (idx < 0) return null;
  return decodeURIComponent(url.slice(idx + PUBLIC_URL_MARKER.length));
}

/** Sanitise a client-supplied filename to a safe storage segment. */
function safeFilename(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  return cleaned.length > 0 ? cleaned : "image";
}

/** Fetch a product's image columns by SKU using the service-role client. */
async function fetchProductBySku(
  supabase: ReturnType<typeof createAdminClient>,
  sku: string,
): Promise<ProductImageRow | null> {
  const { data, error } = await supabase
    .from("products")
    .select("id, sku, image_url, gallery_images")
    .eq("sku", sku)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return (data as ProductImageRow | null) ?? null;
}

// ---------------------------------------------------------------------------
// POST - upload an image (Req 9.2, 9.3, 9.4, 9.5, 9.9)
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest): Promise<NextResponse> {
  const admin = requireAdmin(request);
  if (!admin) return unauthorized();

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "Upload must be multipart/form-data with `sku` and `file` fields." },
      { status: 400 },
    );
  }

  const form = await request.formData();
  const sku = form.get("sku");
  const file = form.get("file");

  if (typeof sku !== "string" || sku.trim() === "") {
    return NextResponse.json({ error: "`sku` is required." }, { status: 400 });
  }
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "`file` is required." }, { status: 400 });
  }

  // Validate type + size BEFORE writing anything (Req 9.5).
  const validation = validateImageFile(file.type, file.size);
  if (!validation.ok) {
    const message =
      validation.reason === "too-large"
        ? "File exceeds the 5 MB size limit."
        : "Unsupported file type. Allowed types: JPEG, PNG, WebP, AVIF.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const supabase = createAdminClient();

  let product: ProductImageRow | null;
  try {
    product = await fetchProductBySku(supabase, sku);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load product." },
      { status: 500 },
    );
  }
  if (!product) {
    return NextResponse.json({ error: `No product found for SKU "${sku}".` }, { status: 404 });
  }

  // Enforce the 5-image-per-SKU limit (Req 9.3, 9.4).
  const current = imagesFromRow(product);
  if (!canAddImage(current.length)) {
    return NextResponse.json(
      { error: "The 5-image limit for this product has been reached." },
      { status: 409 },
    );
  }

  // Store under the `{SKU}/` path convention (Req 9.1, 9.2).
  const objectPath = `${sku}/${Date.now()}-${safeFilename(file.name)}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(objectPath, buffer, { contentType: file.type, upsert: false });

  if (uploadError) {
    // Nothing was written on failure - no partial object remains (Req 9.9).
    return NextResponse.json(
      { error: `Upload did not complete: ${uploadError.message}` },
      { status: 500 },
    );
  }

  const { data: publicData } = supabase.storage.from(BUCKET).getPublicUrl(objectPath);
  const publicUrl = publicData.publicUrl;

  // Mirror the new ordered list into the product row (Req 9.6).
  const nextImages = [...current, publicUrl];
  const columns = mirrorColumns(nextImages);

  const { error: updateError } = await supabase
    .from("products")
    .update(columns)
    .eq("id", product.id);

  if (updateError) {
    // Roll back the stored object so no partial state remains (Req 9.9).
    await supabase.storage.from(BUCKET).remove([objectPath]);
    return NextResponse.json(
      { error: `Upload did not complete: ${updateError.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      uploaded: true,
      imageUrl: publicUrl,
      imageUrlPrimary: columns.image_url,
      galleryImages: columns.gallery_images,
    },
    { status: 201 },
  );
}

// ---------------------------------------------------------------------------
// DELETE - remove an image and promote primary (Req 9.7, 9.8)
// ---------------------------------------------------------------------------

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const admin = requireAdmin(request);
  if (!admin) return unauthorized();

  let body: { sku?: unknown; imageUrl?: unknown; index?: unknown };
  try {
    body = (await request.json()) as { sku?: unknown; imageUrl?: unknown; index?: unknown };
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const sku = body.sku;
  if (typeof sku !== "string" || sku.trim() === "") {
    return NextResponse.json({ error: "`sku` is required." }, { status: 400 });
  }

  const supabase = createAdminClient();

  let product: ProductImageRow | null;
  try {
    product = await fetchProductBySku(supabase, sku);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load product." },
      { status: 500 },
    );
  }
  if (!product) {
    return NextResponse.json({ error: `No product found for SKU "${sku}".` }, { status: 404 });
  }

  const current = imagesFromRow(product);

  // Resolve which image to delete: explicit `imageUrl` or numeric `index`.
  let index: number;
  if (typeof body.imageUrl === "string") {
    index = current.indexOf(body.imageUrl);
  } else if (typeof body.index === "number") {
    index = body.index;
  } else {
    return NextResponse.json(
      { error: "Provide either `imageUrl` or `index` to delete." },
      { status: 400 },
    );
  }

  if (index < 0 || index >= current.length) {
    return NextResponse.json({ error: "Image not found for this product." }, { status: 404 });
  }

  const targetUrl = current[index];
  const objectPath = pathFromPublicUrl(targetUrl);

  // Remove from storage first (Req 9.7).
  if (objectPath) {
    const { error: removeError } = await supabase.storage.from(BUCKET).remove([objectPath]);
    if (removeError) {
      return NextResponse.json(
        { error: `Failed to delete image: ${removeError.message}` },
        { status: 500 },
      );
    }
  }

  // Promote the next image to primary by preserving order (Req 9.8).
  const nextImages = removeImage(current, index);
  const columns = mirrorColumns(nextImages);

  const { error: updateError } = await supabase
    .from("products")
    .update(columns)
    .eq("id", product.id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({
    deleted: true,
    imageUrlPrimary: columns.image_url,
    galleryImages: columns.gallery_images,
  });
}
