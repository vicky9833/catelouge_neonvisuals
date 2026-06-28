// Admin single-product API (Req 7.2, 7.3, 7.7, 7.8).
//
// Handles:
//   - GET    /api/products/[id] → read one product (incl. inactive)
//   - PATCH  /api/products/[id] → update fields/prices with validation,
//                                 atomic duplicate-SKU/slug rejection (Req 7.2, 7.3, 7.7, 7.8)
//   - DELETE /api/products/[id] → delete one product
//
// Every handler re-verifies the admin session server-side (Req 7.9) and uses
// the service-role Supabase client (bypasses RLS). Price validation reuses the
// shared `validatePriceValue` (Req 7.3, 7.8); field/enum ranges reuse
// `validateProduct` (Req 4.2, 4.5–4.8).
import { NextResponse, type NextRequest } from "next/server";

import { requireAdmin, unauthorized } from "@/app/api/products/route";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  mapRowToProduct,
  type Product,
  type ProductRow,
} from "@/lib/products";
import {
  validateProduct,
  validatePriceValue,
  type ProductValidationCandidate,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

/** The five admin-editable monetary fields, mapped camelCase → snake_case column. */
const PRICE_FIELDS: ReadonlyArray<readonly [keyof EditableBody, string]> = [
  ["price", "price"],
  ["priceBulk25", "price_bulk_25"],
  ["priceBulk100", "price_bulk_100"],
  ["personalisationBasePrice", "personalisation_base_price"],
  ["personalisationPremiumPrice", "personalisation_premium_price"],
];

/** Non-price editable fields, mapped camelCase → snake_case column. */
const SCALAR_FIELDS: ReadonlyArray<readonly [keyof EditableBody, string]> = [
  ["sku", "sku"],
  ["name", "name"],
  ["slug", "slug"],
  ["tagline", "tagline"],
  ["description", "description"],
  ["collectionCode", "collection_code"],
  ["collectionName", "collection_name"],
  ["materials", "materials"],
  ["dimensions", "dimensions"],
  ["weight", "weight"],
  ["leadTime", "lead_time"],
  ["moq", "moq"],
  ["personalisationTypes", "personalisation_types"],
  ["personalisationDescription", "personalisation_description"],
  ["imageUrl", "image_url"],
  ["galleryImages", "gallery_images"],
  ["wowFactor", "wow_factor"],
  ["deskTest", "desk_test"],
  ["isNew", "is_new"],
  ["isBestseller", "is_bestseller"],
  ["isActive", "is_active"],
  ["tags", "tags"],
  ["sortOrder", "sort_order"],
  ["metaTitle", "meta_title"],
  ["metaDescription", "meta_description"],
];

interface EditableBody {
  sku?: unknown;
  name?: unknown;
  slug?: unknown;
  tagline?: unknown;
  description?: unknown;
  collectionCode?: unknown;
  collectionName?: unknown;
  price?: unknown;
  priceBulk25?: unknown;
  priceBulk100?: unknown;
  personalisationBasePrice?: unknown;
  personalisationPremiumPrice?: unknown;
  materials?: unknown;
  dimensions?: unknown;
  weight?: unknown;
  leadTime?: unknown;
  moq?: unknown;
  personalisationTypes?: unknown;
  personalisationDescription?: unknown;
  imageUrl?: unknown;
  galleryImages?: unknown;
  wowFactor?: unknown;
  deskTest?: unknown;
  isNew?: unknown;
  isBestseller?: unknown;
  isActive?: unknown;
  tags?: unknown;
  sortOrder?: unknown;
  metaTitle?: unknown;
  metaDescription?: unknown;
}

/** Detect a Postgres unique-violation (23505) and report the conflicting field. */
function uniqueViolationField(
  error: { code?: string; message?: string; details?: string } | null,
): string | null {
  if (!error || error.code !== "23505") return null;
  const haystack = `${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();
  if (haystack.includes("slug")) return "slug";
  if (haystack.includes("sku")) return "sku";
  return "sku or slug";
}

/** Fetch a single product row by id with the service-role client. */
async function fetchProduct(id: string): Promise<Product | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data ? mapRowToProduct(data as ProductRow) : null;
}

// ---------------------------------------------------------------------------
// GET - read one product
// ---------------------------------------------------------------------------

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const admin = requireAdmin(request);
  if (!admin) return unauthorized();

  const { id } = await context.params;
  let product: Product | null;
  try {
    product = await fetchProduct(id);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load product." },
      { status: 500 },
    );
  }

  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  return NextResponse.json({ product });
}

// ---------------------------------------------------------------------------
// PATCH - update one product (Req 7.2, 7.3, 7.7, 7.8)
// ---------------------------------------------------------------------------

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const admin = requireAdmin(request);
  if (!admin) return unauthorized();

  const { id } = await context.params;

  let body: EditableBody;
  try {
    body = (await request.json()) as EditableBody;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  // Load the existing record so we can validate the merged result and so an
  // invalid update leaves the existing values unchanged (Req 7.7, 7.8).
  let existing: Product | null;
  try {
    existing = await fetchProduct(id);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load product." },
      { status: 500 },
    );
  }
  if (!existing) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const updates: Record<string, unknown> = {};

  // --- Price fields: validate each supplied value against the admin price
  //     bound 0.01–999,999.99 (Req 7.3, 7.8). Non-null values are validated;
  //     an explicit null clears an optional bulk/personalisation tier.
  for (const [key, column] of PRICE_FIELDS) {
    if (!(key in body)) continue;
    const raw = (body as Record<string, unknown>)[key];
    if (raw === null) {
      if (key === "price") {
        return NextResponse.json({ error: "price cannot be null." }, { status: 400 });
      }
      updates[column] = null;
      continue;
    }
    if (typeof raw !== "number" && typeof raw !== "string") {
      return NextResponse.json({ error: `${key} must be a number.` }, { status: 400 });
    }
    const result = validatePriceValue(raw);
    if (!result.ok) {
      // Reject the update; existing price values stay unchanged (Req 7.8).
      return NextResponse.json(
        { error: `${key} is invalid: ${result.reason}` },
        { status: 400 },
      );
    }
    updates[column] = result.value;
  }

  // --- Scalar/array fields: copy supplied values to their columns.
  for (const [key, column] of SCALAR_FIELDS) {
    if (!(key in body)) continue;
    updates[column] = (body as Record<string, unknown>)[key];
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No editable fields supplied." }, { status: 400 });
  }

  // --- Merged-candidate field/enum validation (Req 4.2, 4.5–4.8). Validate the
  //     resulting record so range/enum constraints hold post-update.
  const candidate: ProductValidationCandidate = {
    price: "price" in updates ? (updates.price as number) : existing.price,
    priceBulk25: "price_bulk_25" in updates ? (updates.price_bulk_25 as number | null) : existing.priceBulk25,
    priceBulk100: "price_bulk_100" in updates ? (updates.price_bulk_100 as number | null) : existing.priceBulk100,
    personalisationBasePrice:
      "personalisation_base_price" in updates
        ? (updates.personalisation_base_price as number | null)
        : existing.personalisationBasePrice,
    personalisationPremiumPrice:
      "personalisation_premium_price" in updates
        ? (updates.personalisation_premium_price as number | null)
        : existing.personalisationPremiumPrice,
    moq: "moq" in updates ? Number(updates.moq) : existing.moq,
    wowFactor: "wow_factor" in updates ? Number(updates.wow_factor) : existing.wowFactor,
    leadTime:
      "lead_time" in updates
        ? (updates.lead_time === null ? null : Number(updates.lead_time))
        : existing.leadTime,
    sortOrder: "sort_order" in updates ? Number(updates.sort_order) : existing.sortOrder,
    collectionCode: "collection_code" in updates ? String(updates.collection_code) : existing.collectionCode,
    personalisationTypes:
      "personalisation_types" in updates
        ? (Array.isArray(updates.personalisation_types)
            ? (updates.personalisation_types as unknown[]).map((t) => String(t))
            : [])
        : existing.personalisationTypes,
  };

  const validation = validateProduct(candidate);
  if (!validation.ok) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("products")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    const field = uniqueViolationField(error);
    if (field) {
      // Atomic rejection - the existing record is left unchanged (Req 7.7).
      return NextResponse.json({ error: `${field} is already in use.` }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ product: mapRowToProduct(data as ProductRow) });
}

// ---------------------------------------------------------------------------
// DELETE - remove one product
// ---------------------------------------------------------------------------

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const admin = requireAdmin(request);
  if (!admin) return unauthorized();

  const { id } = await context.params;

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("products")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!data) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, id });
}
