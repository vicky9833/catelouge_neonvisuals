/**
 * Idempotent product seed loader (Task 20.2 - Req 4.1, 4.3, 4.12).
 *
 * Loads the 120-product catalogue (`PRODUCT_SEED`, src/data/products-seed.ts)
 * into the Supabase `products` table using the SERVICE-ROLE client
 * (src/lib/supabase/admin.ts → createAdminClient), which bypasses RLS.
 *
 * Behaviour:
 *  1. Loads env vars from `.env.local` (NEXT_PUBLIC_SUPABASE_URL +
 *     SUPABASE_SERVICE_ROLE_KEY are required by createAdminClient).
 *  2. Validates every seed record with `validateProduct` BEFORE any insert
 *     (Req 4.3). Records that fail validation are skipped and reported; they
 *     never reach the database.
 *  3. UPSERTs valid records by `sku` (onConflict: 'sku') so the script is safe
 *     to re-run any number of times (idempotent).
 *  4. Prints an inserted / updated / skipped summary.
 *
 * Run with:  npm run seed   (resolves to `tsx scripts/seed-products.ts`)
 *
 * ⚠️ Uses the service-role key - run from a trusted environment only.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { PRODUCT_SEED, type ProductSeed } from "@/data/products-seed";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateProduct } from "@/lib/validation";

/**
 * Minimal `.env.local` loader. Parses `KEY=VALUE` lines (ignoring blanks and
 * `#` comments) and assigns them to `process.env` without overwriting values
 * already present in the environment. Kept dependency-free on purpose.
 */
function loadEnvLocal(): void {
  const envPath = resolve(process.cwd(), ".env.local");
  let raw: string;
  try {
    raw = readFileSync(envPath, "utf8");
  } catch {
    // No .env.local present - fall back to the ambient environment.
    console.warn(`No .env.local found at ${envPath}; using ambient environment.`);
    return;
  }

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    // Strip surrounding single or double quotes, if present.
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }
}

/** Shape of a `products` row to upsert - snake_case DB columns (Req 4.1). */
interface ProductInsertRow {
  sku: string;
  name: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  collection_code: string;
  collection_name: string;
  price: number;
  price_bulk_25: number | null;
  price_bulk_100: number | null;
  personalisation_base_price: number | null;
  personalisation_premium_price: number | null;
  materials: string | null;
  dimensions: string | null;
  weight: string | null;
  lead_time: number | null;
  moq: number;
  personalisation_types: string[];
  personalisation_description: string | null;
  wow_factor: number;
  desk_test: boolean;
  is_new: boolean;
  is_bestseller: boolean;
  is_active: boolean;
  tags: string[];
  sort_order: number;
  meta_title: string | null;
  meta_description: string | null;
}

/** Map a camelCase {@link ProductSeed} to a snake_case DB insert row. */
function toInsertRow(seed: ProductSeed): ProductInsertRow {
  return {
    sku: seed.sku,
    name: seed.name,
    slug: seed.slug,
    tagline: seed.tagline,
    description: seed.description,
    collection_code: seed.collectionCode,
    collection_name: seed.collectionName,
    price: seed.price,
    price_bulk_25: seed.priceBulk25,
    price_bulk_100: seed.priceBulk100,
    personalisation_base_price: seed.personalisationBasePrice,
    personalisation_premium_price: seed.personalisationPremiumPrice,
    materials: seed.materials,
    dimensions: seed.dimensions,
    weight: seed.weight,
    lead_time: seed.leadTime,
    moq: seed.moq,
    personalisation_types: seed.personalisationTypes,
    personalisation_description: seed.personalisationDescription,
    // NOTE: image_url and gallery_images are intentionally OMITTED from the
    // upsert payload so that re-seeding never overwrites images set by the
    // image-ingestion script (scripts/ingest-images-mapped.ts). New rows fall
    // back to the column defaults (null / empty array); existing rows keep
    // their ingested images untouched.
    wow_factor: seed.wowFactor,
    desk_test: seed.deskTest,
    is_new: seed.isNew,
    is_bestseller: seed.isBestseller,
    is_active: seed.isActive,
    tags: seed.tags,
    sort_order: seed.sortOrder,
    meta_title: seed.metaTitle,
    meta_description: seed.metaDescription,
  };
}

async function main(): Promise<void> {
  loadEnvLocal();

  console.log(`Seeding ${PRODUCT_SEED.length} products into Supabase…\n`);

  // --- 1. Validate BEFORE insert (Req 4.3) ---------------------------------
  const valid: ProductSeed[] = [];
  let skipped = 0;

  for (const seed of PRODUCT_SEED) {
    const result = validateProduct(seed);
    if (result.ok) {
      valid.push(seed);
    } else {
      skipped += 1;
      const reasons = result.errors.map((e) => `${e.field}: ${e.reason}`).join("; ");
      console.warn(`  ⚠️  SKIP ${seed.sku} (${seed.name}) - ${reasons}`);
    }
  }

  if (valid.length === 0) {
    console.log("\nNo valid records to upsert. Nothing to do.");
    printSummary(0, 0, skipped);
    return;
  }

  const supabase = createAdminClient();

  // --- 2. Determine inserted vs updated (for an accurate summary) ----------
  const validSkus = valid.map((s) => s.sku);
  const { data: existingRows, error: selectError } = await supabase
    .from("products")
    .select("sku")
    .in("sku", validSkus);

  if (selectError) {
    throw new Error(`Failed to read existing SKUs: ${selectError.message}`);
  }

  const existingSkus = new Set((existingRows ?? []).map((r: { sku: string }) => r.sku));
  const updated = validSkus.filter((sku) => existingSkus.has(sku)).length;
  const inserted = valid.length - updated;

  // --- 3. Idempotent UPSERT by sku (Req 4.12) ------------------------------
  const rows = valid.map(toInsertRow);
  const { error: upsertError } = await supabase
    .from("products")
    .upsert(rows, { onConflict: "sku" });

  if (upsertError) {
    throw new Error(`Upsert failed: ${upsertError.message}`);
  }

  printSummary(inserted, updated, skipped);
}

function printSummary(inserted: number, updated: number, skipped: number): void {
  console.log("\n─────────────────────────────");
  console.log("  Seed summary");
  console.log("─────────────────────────────");
  console.log(`  Inserted: ${inserted}`);
  console.log(`  Updated:  ${updated}`);
  console.log(`  Skipped:  ${skipped}`);
  console.log("─────────────────────────────");
}

main().catch((err: unknown) => {
  console.error("\n❌ Seed failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
