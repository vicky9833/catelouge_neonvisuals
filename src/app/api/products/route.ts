// Admin product collection API (Req 4.3, 4.4, 7.2, 7.3, 7.7, 7.8, 7.9, 8.1–8.9).
//
// Handles:
//   - GET  /api/products            → list ALL products incl. inactive (Req 7.1)
//   - GET  /api/products?export=csv → price CSV export, exact header (Req 8.1)
//   - POST /api/products            → create a product (Req 4.3, 4.4, 7.2, 7.7)
//   - POST /api/products?mode=csv-preview → non-mutating change preview (Req 8.2–8.7, 8.9)
//   - POST /api/products?mode=csv-apply   → apply confirmed changes, ≤1000 rows (Req 8.8)
//
// Every handler re-verifies the admin session server-side (defense in depth
// beyond middleware, Req 7.9) and uses the service-role Supabase client which
// bypasses RLS. All pure logic is delegated to the existing helpers in
// `@/lib/validation`, `@/lib/csv`, and `@/lib/products`.
import { NextResponse, type NextRequest } from "next/server";

import { verifySession, type SessionPayload } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getAllProductsForAdmin,
  mapRowToProduct,
  type Product,
  type ProductRow,
} from "@/lib/products";
import {
  validateProduct,
  type ProductValidationCandidate,
} from "@/lib/validation";
import {
  buildPricePreview,
  exportPriceCsv,
  parsePriceCsv,
} from "@/lib/csv";

// These routes mutate data and read admin sessions; never statically cache.
export const dynamic = "force-dynamic";

// ---------------------------------------------------------------------------
// Shared admin session gate (re-used by the sibling /api/products/[id] and
// /api/upload route handlers). Next.js only treats HTTP-method named exports
// as handlers, so exporting these helpers from a route module is safe.
// ---------------------------------------------------------------------------

/**
 * Name of the httpOnly session cookie set by `/api/auth` (task 15.4). Defined
 * here as the single source of truth so every admin API gate reads the same
 * cookie. The login route MUST set a cookie of this name carrying the token
 * issued by `issueSession` in `@/lib/auth`.
 */
export const SESSION_COOKIE_NAME = "nv_admin_session";

/**
 * Re-verify the admin session for a mutating/admin request (Req 7.9). Reads the
 * session cookie, verifies its signature, and enforces the 30-minute
 * inactivity rule (Req 6.9). Returns the decoded payload when the caller is an
 * authenticated admin, otherwise `null`.
 */
export function requireAdmin(request: NextRequest): SessionPayload | null {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return verifySession(token, { enforceInactivity: true });
}

/** Standard 401 for requests that are not an authenticated admin (Req 7.9). */
export function unauthorized(): NextResponse {
  return NextResponse.json(
    { error: "Unauthorized. Admin authentication is required." },
    { status: 401 },
  );
}

// ---------------------------------------------------------------------------
// camelCase → snake_case row construction (insert/update payloads)
// ---------------------------------------------------------------------------

/** Coerce an arbitrary input into a trimmed string, or `null` when absent. */
function asNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

/** Coerce into a string array, defaulting to an empty array. */
function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v));
  return [];
}

/**
 * Build a candidate object (camelCase) for {@link validateProduct} from raw
 * JSON input, applying the Req 4.12 defaults (price 0, moq 1, wow_factor 5).
 */
function toValidationCandidate(body: Record<string, unknown>): ProductValidationCandidate {
  return {
    price: body.price === undefined ? 0 : Number(body.price),
    priceBulk25: body.priceBulk25 === undefined || body.priceBulk25 === null ? null : Number(body.priceBulk25),
    priceBulk100: body.priceBulk100 === undefined || body.priceBulk100 === null ? null : Number(body.priceBulk100),
    personalisationBasePrice:
      body.personalisationBasePrice === undefined || body.personalisationBasePrice === null
        ? null
        : Number(body.personalisationBasePrice),
    personalisationPremiumPrice:
      body.personalisationPremiumPrice === undefined || body.personalisationPremiumPrice === null
        ? null
        : Number(body.personalisationPremiumPrice),
    moq: body.moq === undefined ? 1 : Number(body.moq),
    wowFactor: body.wowFactor === undefined ? 5 : Number(body.wowFactor),
    leadTime: body.leadTime === undefined || body.leadTime === null ? null : Number(body.leadTime),
    sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
    collectionCode: body.collectionCode === undefined ? undefined : String(body.collectionCode),
    personalisationTypes: Array.isArray(body.personalisationTypes)
      ? body.personalisationTypes.map((t) => String(t))
      : [],
  };
}

/**
 * Build a full snake_case insert row from raw create input, applying defaults
 * (Req 4.12). Assumes the candidate has already passed {@link validateProduct}.
 */
function buildInsertRow(body: Record<string, unknown>): Record<string, unknown> {
  return {
    sku: String(body.sku),
    name: String(body.name),
    slug: String(body.slug),
    tagline: asNullableString(body.tagline),
    description: asNullableString(body.description),
    collection_code: String(body.collectionCode),
    collection_name: String(body.collectionName),
    price: body.price === undefined ? 0 : Number(body.price),
    price_bulk_25: body.priceBulk25 === undefined || body.priceBulk25 === null ? null : Number(body.priceBulk25),
    price_bulk_100: body.priceBulk100 === undefined || body.priceBulk100 === null ? null : Number(body.priceBulk100),
    personalisation_base_price:
      body.personalisationBasePrice === undefined || body.personalisationBasePrice === null
        ? null
        : Number(body.personalisationBasePrice),
    personalisation_premium_price:
      body.personalisationPremiumPrice === undefined || body.personalisationPremiumPrice === null
        ? null
        : Number(body.personalisationPremiumPrice),
    materials: asNullableString(body.materials),
    dimensions: asNullableString(body.dimensions),
    weight: asNullableString(body.weight),
    lead_time: body.leadTime === undefined || body.leadTime === null ? null : Number(body.leadTime),
    moq: body.moq === undefined ? 1 : Number(body.moq),
    personalisation_types: asStringArray(body.personalisationTypes),
    personalisation_description: asNullableString(body.personalisationDescription),
    image_url: asNullableString(body.imageUrl),
    gallery_images: asStringArray(body.galleryImages),
    wow_factor: body.wowFactor === undefined ? 5 : Number(body.wowFactor),
    desk_test: body.deskTest === undefined ? true : Boolean(body.deskTest),
    is_new: body.isNew === undefined ? false : Boolean(body.isNew),
    is_bestseller: body.isBestseller === undefined ? false : Boolean(body.isBestseller),
    is_active: body.isActive === undefined ? true : Boolean(body.isActive),
    tags: asStringArray(body.tags),
    sort_order: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
    meta_title: asNullableString(body.metaTitle),
    meta_description: asNullableString(body.metaDescription),
  };
}

/**
 * Detect a Postgres unique-violation (SQLSTATE 23505) and map it to the field
 * (sku/slug) that conflicted so the caller can report it (Req 4.3, 4.4, 7.7).
 */
function uniqueViolationField(error: { code?: string; message?: string; details?: string } | null): string | null {
  if (!error || error.code !== "23505") return null;
  const haystack = `${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();
  if (haystack.includes("slug")) return "slug";
  if (haystack.includes("sku")) return "sku";
  return "sku or slug";
}

// ---------------------------------------------------------------------------
// GET - list all products (Req 7.1) / CSV export (Req 8.1)
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest): Promise<NextResponse> {
  const admin = requireAdmin(request);
  if (!admin) return unauthorized();

  const exportFormat = request.nextUrl.searchParams.get("export");

  let products: Product[];
  try {
    products = await getAllProductsForAdmin();
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load products." },
      { status: 500 },
    );
  }

  // CSV export: exact header `sku,price,price_bulk_25,price_bulk_100` (Req 8.1).
  if (exportFormat === "csv") {
    const csv = exportPriceCsv(products);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="catalog-prices.csv"',
      },
    });
  }

  return NextResponse.json({ products });
}

// ---------------------------------------------------------------------------
// POST - create product / CSV preview+apply
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest): Promise<NextResponse> {
  const admin = requireAdmin(request);
  if (!admin) return unauthorized();

  const mode = request.nextUrl.searchParams.get("mode");
  if (mode === "csv-preview" || mode === "csv-apply") {
    return handleCsv(request, mode);
  }

  return handleCreate(request);
}

/** Create a single product with uniqueness + field-range validation (Req 4, 7). */
async function handleCreate(request: NextRequest): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  // Required identity fields.
  for (const field of ["sku", "name", "slug", "collectionName"] as const) {
    if (body[field] === undefined || body[field] === null || String(body[field]).trim() === "") {
      return NextResponse.json({ error: `"${field}" is required.` }, { status: 400 });
    }
  }

  // Field-range / enum validation (Req 4.2, 4.5–4.8) via the shared validator.
  const result = validateProduct(toValidationCandidate(body));
  if (!result.ok) {
    return NextResponse.json({ error: "Validation failed.", errors: result.errors }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("products")
    .insert(buildInsertRow(body))
    .select("*")
    .single();

  if (error) {
    const field = uniqueViolationField(error);
    if (field) {
      // Atomic rejection - the existing row is left unchanged (Req 4.3, 4.4, 7.7).
      return NextResponse.json({ error: `${field} is already in use.` }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ product: mapRowToProduct(data as ProductRow) }, { status: 201 });
}

/** Read CSV text from either a multipart upload (`file`/`csv` field) or the raw body. */
async function readCsvText(request: NextRequest): Promise<string | null> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (file && typeof file !== "string") {
      return await file.text();
    }
    const csv = form.get("csv");
    if (typeof csv === "string") {
      return csv;
    }
    return null;
  }
  return await request.text();
}

/** CSV preview (non-mutating) and apply (≤1000 rows) flows (Req 8.2–8.9). */
async function handleCsv(request: NextRequest, mode: "csv-preview" | "csv-apply"): Promise<NextResponse> {
  const text = await readCsvText(request);
  if (text === null) {
    return NextResponse.json({ error: "No CSV content supplied." }, { status: 400 });
  }

  // Header check rejects the entire file when wrong/missing (Req 8.3).
  const parsed = parsePriceCsv(text);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  let products: Product[];
  try {
    products = await getAllProductsForAdmin();
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load products." },
      { status: 500 },
    );
  }

  // Match SKUs, validate values, exclude+report invalid rows (Req 8.2, 8.4–8.7).
  const { preview, excluded, totalRows } = buildPricePreview(parsed.rows, products);

  if (mode === "csv-preview") {
    // No mutation before confirmation (Req 8.9).
    return NextResponse.json({
      preview,
      excluded,
      excludedCount: excluded.length,
      totalRows,
    });
  }

  // mode === "csv-apply": apply only the previously-validated rows (Req 8.8).
  if (preview.length > 1000) {
    return NextResponse.json(
      { error: `Too many rows to apply (${preview.length}); the limit is 1000.` },
      { status: 400 },
    );
  }

  const supabase = createAdminClient();
  const results = await Promise.all(
    preview.map((row) =>
      supabase
        .from("products")
        .update({
          price: row.proposedPrice,
          price_bulk_25: row.proposedPriceBulk25,
          price_bulk_100: row.proposedPriceBulk100,
        })
        .eq("id", row.productId),
    ),
  );

  const failed = results.filter((r) => r.error);
  if (failed.length > 0) {
    return NextResponse.json(
      {
        error: "One or more price updates failed to apply.",
        applied: preview.length - failed.length,
        failures: failed.map((r) => r.error?.message),
      },
      { status: 500 },
    );
  }

  return NextResponse.json({
    applied: preview.length,
    excluded,
    excludedCount: excluded.length,
    totalRows,
  });
}
