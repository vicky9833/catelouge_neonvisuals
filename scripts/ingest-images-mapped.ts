/**
 * Mapped image ingestion utility (Req 9.1–9.6).
 *
 * Unlike `scripts/ingest-images.ts` (which expects source subfolders already
 * named after SKUs), this script carries an EXPLICIT mapping from each Product
 * SKU to one or more source folders inside the real product-photo tree:
 *
 *     "C:\neon visuals Product Photos"
 *       <Collection>\
 *         <Product>\                 ← the product
 *           <variant "set">\         ← optional variant subfolders ("sets")
 *             image.jpg
 *
 * For each mapped SKU it:
 *   1. Recursively collects image candidates (.jpg/.jpeg/.png/.webp/.avif)
 *      across the mapped folder(s). When a product folder contains variant
 *      "set" subfolders, images are SPREAD across the sets (one from each set
 *      first, then a second pass, …) so the chosen 5 are varied (Req 9.6).
 *   2. Validates every candidate with `validateImageFile` (MIME + 5 MB size,
 *      reusing src/lib/images.ts); invalid files are skipped and reported
 *      (Req 9.5).
 *   3. Caps the selection at MAX_IMAGES (5) per SKU (Req 9.3, 9.4).
 *   4. Uploads the accepted files to `catalog-images/{SKU}/` via the
 *      service-role client (upsert: true) (Req 9.1, 9.2).
 *   5. Mirrors ordering into the product row: `image_url` = first uploaded
 *      public URL, `gallery_images` = the rest (Req 9.6).
 *   6. Prints a per-SKU uploaded count and a final list of SKUs left WITHOUT
 *      images (mapped SKUs that uploaded nothing + any catalogue SKU with no
 *      mapping / no photos).
 *
 * Run with:  npm run ingest-mapped   (resolves to `tsx scripts/ingest-images-mapped.ts`)
 *
 * ⚠️ Uses the service-role key - run from a trusted environment only.
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { extname, join, resolve, basename } from "node:path";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  MAX_IMAGES,
  validateImageFile,
  type SupportedImageType,
} from "@/lib/images";

/** Root of the real product-photo tree (absolute, outside the repo). */
const PHOTOS_ROOT = "C:\\neon visuals Product Photos";

/** Storage bucket that holds all product images (Req 9.1, 9.11). */
const BUCKET = "catalog-images";

/** Lower-cased file extension → supported image MIME type (Req 9.5). */
const EXTENSION_MIME: Record<string, SupportedImageType> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

/**
 * EXPLICIT SKU → source-folder mapping, derived from the real folder tree.
 * Paths are RELATIVE to {@link PHOTOS_ROOT}. A SKU may map to more than one
 * folder (folded variants). SKUs absent from this map have no photographed
 * product and remain catalogue-only placeholders.
 */
const SKU_FOLDERS: Record<string, string[]> = {
  // --- Collection A - Welcome & Onboarding (ON BOARDING KIT) --------------
  "NV-A01": ["ON BOARDING KIT\\BOTTLE\\COPPER BOTTLE"],
  "NV-A02": ["ON BOARDING KIT\\TUMBLER"],
  "NV-A03": ["ON BOARDING KIT\\DIARY"],
  "NV-A04": ["ON BOARDING KIT\\PEN"],
  "NV-A05": ["ON BOARDING KIT\\MULE MUG"],
  "NV-A06": ["ON BOARDING KIT\\LAPTOP STICKER"],
  "NV-A07": ["ON BOARDING KIT\\MOUSE PAD"],
  "NV-A08": ["ON BOARDING KIT\\BACKPACK"],
  "NV-A09": ["ON BOARDING KIT\\HOODIE"],
  "NV-A10": ["ON BOARDING KIT\\T-SHIRT"],
  "NV-A11": ["ON BOARDING KIT\\MUG"],
  "NV-A12": ["ON BOARDING KIT\\BOTTLE\\SILVER BOTTLE"],
  "NV-A13": ["ON BOARDING KIT\\TO DO LIST DIARY"],
  "NV-A14": ["ON BOARDING KIT\\KEY CHAIN"],
  "NV-A15": ["ON BOARDING KIT\\SEED CARD"],
  "NV-A16": ["ON BOARDING KIT\\PHONE STAND"],
  "NV-A17": ["ON BOARDING KIT\\TOTE BAG"],

  // --- Collection B - Milestone & Work Anniversary ------------------------
  "NV-B01": ["MILESTONE AND WORK ANNIVERSARY\\ONE YEAR\\ACRYLIC TROPHY LED BASE"],
  "NV-B02": ["MILESTONE AND WORK ANNIVERSARY\\ONE YEAR\\ENGRAVED WOOD PHOTO FRAME"],
  "NV-B03": ["MILESTONE AND WORK ANNIVERSARY\\ONE YEAR\\MUG"],
  "NV-B04": ["MILESTONE AND WORK ANNIVERSARY\\ONE YEAR\\LEATHER CARD OR PASSPORT HOLDER"],
  "NV-B05": ["MILESTONE AND WORK ANNIVERSARY\\FIVE YEAR\\CRYSTAL AWARD WITH NAME AND DATE"],
  "NV-B06": ["MILESTONE AND WORK ANNIVERSARY\\FIVE YEAR\\LEATHER BAG"],
  "NV-B07": ["MILESTONE AND WORK ANNIVERSARY\\FIVE YEAR\\WOOD PLUS BRASS OR MAGNETIC CLOCK (INSTA INSPIRED)"],
  "NV-B08": ["MILESTONE AND WORK ANNIVERSARY\\ONE YEAR\\COPPER BOTTLE"],
  "NV-B09": ["MILESTONE AND WORK ANNIVERSARY\\FIVE YEAR\\COPPER BAR SET"],
  "NV-B10": ["MILESTONE AND WORK ANNIVERSARY\\TEN YEAR\\ACHIEVEMENT COIN DIE-CAST"],
  "NV-B11": ["MILESTONE AND WORK ANNIVERSARY\\TEN YEAR\\BRASS TROPHY HERITAGE"],
  "NV-B12": ["MILESTONE AND WORK ANNIVERSARY\\TEN YEAR\\PREMIUM LEATHER BAG"],
  "NV-B13": ["MILESTONE AND WORK ANNIVERSARY\\TEN YEAR\\MOKOBARA BAGS"],
  "NV-B14": ["MILESTONE AND WORK ANNIVERSARY\\ONE YEAR\\LUNCH BOX"],
  // NV-B15 (Anniversary Celebration Gift Box) - no photo set → placeholder.

  // --- Collection C - CEO & Leadership Recognition ------------------------
  "NV-C01": ["CEO & LEADERSHIP RECOGNITION\\WAX-SEALED CEO LETTER+GIFT"],
  "NV-C02": ["CEO & LEADERSHIP RECOGNITION\\EXCEUTIVE PEN SET WOOD BOX"],
  "NV-C03": ["CEO & LEADERSHIP RECOGNITION\\ILLUSTRATED PORTRAIT FRAMED"],
  "NV-C04": ["CEO & LEADERSHIP RECOGNITION\\MARBLE TROPHY BRASS PLATE"],
  "NV-C05": ["CEO & LEADERSHIP RECOGNITION\\COPPER VISKI SET+TRAY"],
  "NV-C06": ["CEO & LEADERSHIP RECOGNITION\\ACHIEVEMENT GOLD VELVET COIN"],
  "NV-C07": ["CEO & LEADERSHIP RECOGNITION\\CURATE BOX GIFT+NOTE"],
  "NV-C08": ["CEO & LEADERSHIP RECOGNITION\\LEATHER EMBOSSED PORTFOLIO"],
  "NV-C09": ["CEO & LEADERSHIP RECOGNITION\\CRYSTAL STAR TROPHY 3D LEASER"],
  "NV-C10": ["CEO & LEADERSHIP RECOGNITION\\PREMIUM HAMPER 5 ITEM CEO"],
  "NV-C11": ["CEO & LEADERSHIP RECOGNITION\\BRASS DESK GLOBE NAME BASE"],
  // NV-C12 (CEO Crystal Award Tower) - no photo set → placeholder.

  // --- Collection D - Festive & Seasonal ----------------------------------
  "NV-D01": ["FESTIVE AND SEASONAL\\DIWALI BRASS DIYA SET"],
  "NV-D02": ["FESTIVE AND SEASONAL\\DIWALI SOY CANDLE FESTIVE TIN"],
  "NV-D03": ["FESTIVE AND SEASONAL\\TERRACOATA LAMP SET"],
  "NV-D04": ["FESTIVE AND SEASONAL\\CHRISTMAS ACRYLIC ORNAMENT"],
  "NV-D05": ["FESTIVE AND SEASONAL\\CHRISTMAS 3D PRINTED CALENDER OR NEVER EXPIRING CALENDER (INSTA INSPIRED)"],
  "NV-D06": ["FESTIVE AND SEASONAL\\FESTIVE BLOCK PRINT TOTE"],
  "NV-D07": ["FESTIVE AND SEASONAL\\PONGAL BRASS THALI SET"],
  "NV-D08": ["FESTIVE AND SEASONAL\\PREMIUM WINE SET"],
  "NV-D09": ["FESTIVE AND SEASONAL\\BOTTLE DISPENSER"],
  "NV-D10": ["FESTIVE AND SEASONAL\\BOOK LAMP (INSTA INSPIRED)"],
  // NV-D11 (IPL Fan Kit) - no photo set → placeholder.
  "NV-D12": ["FESTIVE AND SEASONAL\\EID GIFT BOX+DATES+COPPER UTENSILS"],
  // NV-D13 (Company Anniversary Memento) - no photo set → placeholder.
  // NV-D14 (Event Photo Strip Frame) - no photo set → placeholder.
  "NV-D15": ["FESTIVE AND SEASONAL\\MONSOON CARE KIT PLUS UMBRELLA ( INSTA INSPIRED)"],

  // --- Collection E - Client Appreciation ---------------------------------
  "NV-E01": ["CLIENT APPRECIATION\\LEATHER PORTFOLIO DUAL LOGO"],
  "NV-E02": ["CLIENT APPRECIATION\\ARTISNAL TEA OR COFFE SET"],
  "NV-E03": ["CLIENT APPRECIATION\\BRASS PEN STAND ENGRAVED"],
  "NV-E04": ["CLIENT APPRECIATION\\COPPER DECANTER SET 2 GLASS+"],
  "NV-E05": ["CLIENT APPRECIATION\\DESK SUCCULENT GARDEN 3 PLANTS"],
  "NV-E06": ["CLIENT APPRECIATION\\HANDCRAFTED WOOD BOX PIETRA DURA"],
  "NV-E07": ["CLIENT APPRECIATION\\PARTNERSHIP ANNIVERSARY CRYSTAL"],
  "NV-E08": ["CLIENT APPRECIATION\\MARBLE COASTER BRASS INLAY 6PCS"],
  "NV-E09": ["CLIENT APPRECIATION\\PREMIUM CLIENT HAMPER 8-ITEM"],
  "NV-E10": ["CLIENT APPRECIATION\\MARBLE VISITING CARD HOLDER"],
  "NV-E11": ["CLIENT APPRECIATION\\CITY MAP ART PRINT FRAMED"],
  "NV-E12": ["CLIENT APPRECIATION\\CLIENT SPOTLIGHT BOOKLET PRINT"],

  // --- Collection H - Sustainability & Eco --------------------------------
  "NV-H01": ["SUSTAINABILITY & ECO\\PRESERVED LEAF ENGRAVING"],
  "NV-H02": ["SUSTAINABILITY & ECO\\PLANTABLE SEED PAPER NOTEBOOK"],
  "NV-H03": ["SUSTAINABILITY & ECO\\ENGRAVED BAMBOO DESK ORGANISER"],
  "NV-H04": ["SUSTAINABILITY & ECO\\PLANT KIT HERB GARDEN STARTER"],
  "NV-H05": ["SUSTAINABILITY & ECO\\ORGANIC SOY CANDLE NAMED TIN"],
  "NV-H06": ["SUSTAINABILITY & ECO\\RECYCLED FABRIC NAMED TOTE"],
  "NV-H07": ["SUSTAINABILITY & ECO\\COMPOSTABLE PACKAGING SET"],
  "NV-H08": ["SUSTAINABILITY & ECO\\TREE PLANTING CERTIFICATE FRAMED"],
  "NV-H09": ["SUSTAINABILITY & ECO\\ORGANIC COTTON TEE EMBROIDERED"],
  "NV-H10": ["SUSTAINABILITY & ECO\\TERRACOTA PLANTER HAND-PAINTED"],
  "NV-H11": ["SUSTAINABILITY & ECO\\BEESWAX WRAP SET 3 PCS"],
  "NV-H12": ["SUSTAINABILITY & ECO\\BAMBBO CUTLERRY TRAVEL SET"],

  // --- Collection I - Events & General Gifts ------------------------------
  "NV-I01": ["EVENTS AND GENERAL GIFTS\\3D PRINTED PHOTO ALBUM"],
  "NV-I02": ["EVENTS AND GENERAL GIFTS\\INSTANT FRIDGE MAGNET"],
  "NV-I03": ["EVENTS AND GENERAL GIFTS\\3D PRINTED CALENDER"],
  "NV-I04": ["EVENTS AND GENERAL GIFTS\\MAGNETIC FLUID SPEAKER"],
  "NV-I05": [
    "EVENTS AND GENERAL GIFTS\\COLLAPSIBLE SILICON BOTTLE",
    "EVENTS AND GENERAL GIFTS\\COLLAPSIBLE SILICON CUP",
  ],
  "NV-I06": ["EVENTS AND GENERAL GIFTS\\WATER BOTTLE WITH PHONE STAND"],
  "NV-I07": ["EVENTS AND GENERAL GIFTS\\FOLDABLE SILICON PHONE STAND"],
  "NV-I08": ["EVENTS AND GENERAL GIFTS\\BOOK LAMP"],
  "NV-I09": ["EVENTS AND GENERAL GIFTS\\JELLY FISH LAMP"],
  "NV-I10": ["EVENTS AND GENERAL GIFTS\\TRAVELLING DISPENSER"],
  "NV-I11": ["EVENTS AND GENERAL GIFTS\\DESK ORGANISER KIT"],
  "NV-I12": ["EVENTS AND GENERAL GIFTS\\HOODIE", "EVENTS AND GENERAL GIFTS\\T-SHIRT"],
  "NV-I13": ["EVENTS AND GENERAL GIFTS\\CAP"],

  // --- Collection J - College Events --------------------------------------
  "NV-J01": ["COLLEGE EVENTS\\T-SHIRT"],
  "NV-J02": ["COLLEGE EVENTS\\HOODIE"],
  "NV-J03": ["COLLEGE EVENTS\\CAP"],
  "NV-J04": ["COLLEGE EVENTS\\TOTE BAG"],
  "NV-J05": ["COLLEGE EVENTS\\FLEXIBLE PHONE STAND"],
  "NV-J06": ["COLLEGE EVENTS\\ALL ECO-FRIENDLY PRODUCT"],
  "NV-J07": ["COLLEGE EVENTS\\DIARY", "COLLEGE EVENTS\\PEN"],
  "NV-J08": ["COLLEGE EVENTS\\DIARY"],
};

/**
 * Minimal `.env.local` loader (dependency-free), matching the other scripts:
 * parses `KEY=VALUE` lines and assigns to `process.env` without overwriting
 * existing values.
 */
function loadEnvLocal(): void {
  const envPath = resolve(process.cwd(), ".env.local");
  let raw: string;
  try {
    raw = readFileSync(envPath, "utf8");
  } catch {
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
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

/** A candidate image file on disk. */
interface CandidateFile {
  /** Absolute path. */
  absPath: string;
  /** Object name to use within `{SKU}/` (set-prefixed for uniqueness). */
  objectName: string;
  sizeBytes: number;
  mime: SupportedImageType | null;
}

/** Resolve a file's MIME from its extension, or null if unsupported. */
function mimeForFile(fileName: string): SupportedImageType | null {
  return EXTENSION_MIME[extname(fileName).toLowerCase()] ?? null;
}

/** Recursively collect image files under a directory, sorted by name. */
function collectImagesRecursive(dirAbs: string): string[] {
  const out: string[] = [];
  const entries = readdirSync(dirAbs, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && mimeForFile(e.name) !== null)
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
  for (const f of files) out.push(join(dirAbs, f));
  const subdirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
  for (const d of subdirs) out.push(...collectImagesRecursive(join(dirAbs, d)));
  return out;
}

/**
 * Build the ordered candidate list for one SKU. For each mapped folder, images
 * are grouped by "set" (the folder's immediate subdirectories, plus a root
 * group for files directly inside it). Groups are then interleaved
 * (round-robin) so the selection is spread across variant sets first.
 */
function buildCandidates(folders: string[]): CandidateFile[] {
  const groups: CandidateFile[][] = [];

  for (const rel of folders) {
    const folderAbs = join(PHOTOS_ROOT, rel);
    if (!existsSync(folderAbs)) {
      console.warn(`     ⚠️  mapped folder missing: ${rel}`);
      continue;
    }
    const entries = readdirSync(folderAbs, { withFileTypes: true });

    // Root group: image files directly inside the mapped folder.
    const rootFiles = entries
      .filter((e) => e.isFile() && mimeForFile(e.name) !== null)
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
    if (rootFiles.length > 0) {
      groups.push(
        rootFiles.map((name) => toCandidate(join(folderAbs, name), name)),
      );
    }

    // One group per variant "set" subfolder.
    const subdirs = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
    for (const sub of subdirs) {
      const imgs = collectImagesRecursive(join(folderAbs, sub));
      if (imgs.length > 0) {
        groups.push(imgs.map((abs) => toCandidate(abs, `${sub}__${basename(abs)}`)));
      }
    }
  }

  // Round-robin interleave across groups for variety (Req 9.6).
  const ordered: CandidateFile[] = [];
  let idx = 0;
  let added = true;
  while (added) {
    added = false;
    for (const g of groups) {
      if (idx < g.length) {
        ordered.push(g[idx]);
        added = true;
      }
    }
    idx += 1;
  }
  return ordered;
}

/** Build a {@link CandidateFile}, sanitising the object name for storage. */
function toCandidate(absPath: string, rawName: string): CandidateFile {
  const sizeBytes = statSync(absPath).size;
  // Keep storage keys tidy & safe: collapse whitespace and strip odd chars.
  const objectName = rawName
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "")
    .toLowerCase();
  return { absPath, objectName, sizeBytes, mime: mimeForFile(absPath) };
}

/** Per-SKU outcome. */
interface SkuReport {
  sku: string;
  uploaded: number;
  invalid: number;
}

async function ingestSku(
  supabase: ReturnType<typeof createAdminClient>,
  sku: string,
  folders: string[],
): Promise<SkuReport> {
  const report: SkuReport = { sku, uploaded: 0, invalid: 0 };

  const candidates = buildCandidates(folders);

  // Validate (MIME + size) and cap at MAX_IMAGES (Req 9.3–9.5).
  const accepted: CandidateFile[] = [];
  for (const file of candidates) {
    if (accepted.length >= MAX_IMAGES) break;
    if (file.mime === null) {
      report.invalid += 1;
      continue;
    }
    const result = validateImageFile(file.mime, file.sizeBytes);
    if (!result.ok) {
      report.invalid += 1;
      continue;
    }
    accepted.push(file);
  }

  if (accepted.length === 0) return report;

  // Upload accepted files under `{SKU}/` (Req 9.1, 9.2).
  const publicUrls: string[] = [];
  const usedNames = new Set<string>();
  let order = 0;
  for (const file of accepted) {
    // Guarantee a unique, deterministic object key per SKU.
    let name = file.objectName;
    if (usedNames.has(name)) name = `${order}-${name}`;
    usedNames.add(name);
    const objectPath = `${sku}/${String(order + 1).padStart(2, "0")}-${name}`;
    order += 1;

    const bytes = readFileSync(file.absPath);
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(objectPath, bytes, {
        contentType: file.mime as string,
        upsert: true,
      });

    if (uploadError) {
      report.invalid += 1;
      console.warn(`     ✗ upload failed (${basename(file.absPath)}): ${uploadError.message}`);
      continue;
    }

    const { data } = supabase.storage.from(BUCKET).getPublicUrl(objectPath);
    publicUrls.push(data.publicUrl);
    report.uploaded += 1;
  }

  if (publicUrls.length === 0) return report;

  // Mirror ordering: primary = first, gallery = rest (Req 9.6).
  const [primary, ...gallery] = publicUrls;
  const { error: updateError } = await supabase
    .from("products")
    .update({ image_url: primary, gallery_images: gallery })
    .eq("sku", sku);

  if (updateError) {
    throw new Error(`Failed to update product ${sku}: ${updateError.message}`);
  }

  return report;
}

async function main(): Promise<void> {
  loadEnvLocal();

  if (!existsSync(PHOTOS_ROOT)) {
    console.error(`Photo root not found: ${PHOTOS_ROOT}`);
    process.exitCode = 1;
    return;
  }

  const supabase = createAdminClient();

  // All catalogue SKUs (to compute the "without images" list at the end).
  const { data: allRows, error: allErr } = await supabase
    .from("products")
    .select("sku")
    .order("sku");
  if (allErr) throw new Error(`Failed to list products: ${allErr.message}`);
  const allSkus = (allRows ?? []).map((r: { sku: string }) => r.sku);

  const mappedSkus = Object.keys(SKU_FOLDERS).sort((a, b) => a.localeCompare(b));
  console.log(`Ingesting images for ${mappedSkus.length} mapped SKU(s)…\n`);

  const reports: SkuReport[] = [];
  for (const sku of mappedSkus) {
    if (!allSkus.includes(sku)) {
      console.warn(`  ⚠️  ${sku}: mapped but not found in products table - skipping`);
      continue;
    }
    const report = await ingestSku(supabase, sku, SKU_FOLDERS[sku]);
    reports.push(report);
    const extra = report.invalid > 0 ? `, skipped ${report.invalid}` : "";
    console.log(`  ${report.uploaded > 0 ? "✅" : "⚠️ "} ${sku}: uploaded ${report.uploaded}${extra}`);
  }

  // SKUs left without images = uploaded 0 (mapped) ∪ unmapped catalogue SKUs.
  const withImages = new Set(reports.filter((r) => r.uploaded > 0).map((r) => r.sku));
  const withoutImages = allSkus.filter((s) => !withImages.has(s)).sort((a, b) => a.localeCompare(b));

  const totalUploaded = reports.reduce((n, r) => n + r.uploaded, 0);

  console.log("\n─────────────────────────────");
  console.log("  Mapped ingestion summary");
  console.log("─────────────────────────────");
  console.log(`  Catalogue SKUs:    ${allSkus.length}`);
  console.log(`  Mapped SKUs:       ${mappedSkus.length}`);
  console.log(`  SKUs with images:  ${withImages.size}`);
  console.log(`  Images uploaded:   ${totalUploaded}`);
  console.log("─────────────────────────────");
  console.log("\n  Per-SKU uploaded counts:");
  for (const r of reports) {
    console.log(`    ${r.sku}: ${r.uploaded}`);
  }
  console.log(`\n  SKUs WITHOUT images (${withoutImages.length}):`);
  console.log(`    ${withoutImages.join(", ")}`);
}

main().catch((err: unknown) => {
  console.error("\n❌ Mapped ingestion failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
