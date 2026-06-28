/**
 * Image-folder ingestion utility (Task 21.1 - Req 9.1–9.6).
 *
 * A CLI that walks a source folder whose immediate subfolders are named after
 * Product SKUs, uploads each subfolder's images to the `catalog-images`
 * Supabase Storage bucket under the `{SKU}/` prefix (Req 9.1), and mirrors the
 * resulting ordering into `products.image_url` (primary) and
 * `products.gallery_images` (the rest) (Req 9.6).
 *
 * Layout expected:
 *
 *   <source>/
 *     NV-A-001/        ← folder name === Product SKU
 *       01-main.jpg
 *       02-side.png
 *     NV-A-002/
 *       hero.webp
 *
 * Behaviour:
 *  1. Loads env vars from `.env.local` (NEXT_PUBLIC_SUPABASE_URL +
 *     SUPABASE_SERVICE_ROLE_KEY are required by createAdminClient).
 *  2. Maps each immediate subfolder name → a SKU and resolves it against the
 *     `products` table. Unknown SKUs are skipped and reported.
 *  3. Validates every candidate file with `validateImageFile` (MIME + size,
 *     reusing src/lib/images.ts). Invalid files are excluded and reported
 *     (Req 9.5).
 *  4. Enforces the 5-image-per-SKU cap (MAX_IMAGES). Files beyond the cap are
 *     excluded and reported as over-limit (Req 9.3, 9.4).
 *  5. Uploads the accepted files (deterministic, sorted by filename) under
 *     `{SKU}/`, treating the first as the primary image (Req 9.6), then
 *     updates `image_url` / `gallery_images` for that SKU.
 *  6. Prints a per-SKU and overall summary of uploaded / skipped / over-limit /
 *     invalid files.
 *
 * Run with:  npm run ingest-images -- <path-to-source-folder>
 *            (resolves to `tsx scripts/ingest-images.ts <path>`)
 *
 * ⚠️ Uses the service-role key - run from a trusted environment only.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  MAX_IMAGES,
  validateImageFile,
  type SupportedImageType,
} from "@/lib/images";

/** Storage bucket that holds all product images (Req 9.1, 9.11). */
const BUCKET = "catalog-images";

/**
 * Map a lower-cased file extension to a supported image MIME type. Extensions
 * not present here are treated as unsupported (Req 9.5) and excluded.
 */
const EXTENSION_MIME: Record<string, SupportedImageType> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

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
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }
}

/** A file on disk considered for upload. */
interface CandidateFile {
  name: string;
  absPath: string;
  sizeBytes: number;
  /** Resolved MIME type, or null when the extension is unsupported. */
  mime: SupportedImageType | null;
}

/** Per-SKU ingestion outcome counters for the final report. */
interface SkuReport {
  sku: string;
  uploaded: string[];
  invalid: { name: string; reason: string }[];
  overLimit: string[];
}

/** Resolve a file's MIME type from its extension, or null if unsupported. */
function mimeForFile(fileName: string): SupportedImageType | null {
  const ext = extname(fileName).toLowerCase();
  return EXTENSION_MIME[ext] ?? null;
}

/**
 * List the immediate image-candidate files within a SKU folder, sorted by name
 * for deterministic primary-image selection (Req 9.6).
 */
function listCandidateFiles(folderAbs: string): CandidateFile[] {
  const entries = readdirSync(folderAbs, { withFileTypes: true });
  const files: CandidateFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const absPath = join(folderAbs, entry.name);
    const sizeBytes = statSync(absPath).size;
    files.push({
      name: entry.name,
      absPath,
      sizeBytes,
      mime: mimeForFile(entry.name),
    });
  }
  files.sort((a, b) => a.name.localeCompare(b.name));
  return files;
}

/**
 * Ingest a single SKU folder: validate, cap, upload, and update the product
 * row. Returns a {@link SkuReport} describing what happened. The product is
 * assumed to already exist (resolved by the caller).
 */
async function ingestSku(
  supabase: ReturnType<typeof createAdminClient>,
  sku: string,
  folderAbs: string,
): Promise<SkuReport> {
  const report: SkuReport = { sku, uploaded: [], invalid: [], overLimit: [] };

  const candidates = listCandidateFiles(folderAbs);

  // --- 1. Validate MIME type + size (Req 9.5) ------------------------------
  const valid: CandidateFile[] = [];
  for (const file of candidates) {
    if (file.mime === null) {
      report.invalid.push({ name: file.name, reason: "unsupported file type" });
      continue;
    }
    const result = validateImageFile(file.mime, file.sizeBytes);
    if (!result.ok) {
      const reason =
        result.reason === "too-large"
          ? "file exceeds the 5 MB limit"
          : "unsupported file type";
      report.invalid.push({ name: file.name, reason });
      continue;
    }
    valid.push(file);
  }

  // --- 2. Enforce the 5-image-per-SKU cap (Req 9.3, 9.4) -------------------
  const accepted = valid.slice(0, MAX_IMAGES);
  for (const extra of valid.slice(MAX_IMAGES)) {
    report.overLimit.push(extra.name);
  }

  if (accepted.length === 0) {
    return report;
  }

  // --- 3. Upload accepted files under `{SKU}/` (Req 9.1, 9.2) --------------
  const publicUrls: string[] = [];
  for (const file of accepted) {
    const objectPath = `${sku}/${file.name}`;
    const bytes = readFileSync(file.absPath);
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(objectPath, bytes, {
        contentType: file.mime as string,
        upsert: true,
      });

    if (uploadError) {
      // Upload failed - exclude this file and report it; do not write a partial
      // record for it (Req 9.9). Continue with the remaining files.
      report.invalid.push({ name: file.name, reason: `upload failed: ${uploadError.message}` });
      continue;
    }

    const { data } = supabase.storage.from(BUCKET).getPublicUrl(objectPath);
    publicUrls.push(data.publicUrl);
    report.uploaded.push(file.name);
  }

  if (publicUrls.length === 0) {
    return report;
  }

  // --- 4. Mirror ordering: primary = first, rest = gallery (Req 9.6) -------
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
  const sourceArg = process.argv[2];
  if (!sourceArg) {
    console.error("Usage: npm run ingest-images -- <path-to-source-folder>");
    console.error(
      "  Each immediate subfolder must be named after a Product SKU and contain its images.",
    );
    process.exitCode = 1;
    return;
  }

  const sourceAbs = resolve(process.cwd(), sourceArg);
  let sourceStat;
  try {
    sourceStat = statSync(sourceAbs);
  } catch {
    console.error(`Source folder not found: ${sourceAbs}`);
    process.exitCode = 1;
    return;
  }
  if (!sourceStat.isDirectory()) {
    console.error(`Source path is not a directory: ${sourceAbs}`);
    process.exitCode = 1;
    return;
  }

  loadEnvLocal();

  // Immediate subfolders → SKU candidates.
  const skuFolders = readdirSync(sourceAbs, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  if (skuFolders.length === 0) {
    console.log(`No SKU subfolders found in ${sourceAbs}. Nothing to do.`);
    return;
  }

  console.log(
    `Ingesting images from ${skuFolders.length} folder(s) in ${sourceAbs}\n`,
  );

  const supabase = createAdminClient();

  const reports: SkuReport[] = [];
  const skippedSkus: { sku: string; reason: string }[] = [];

  for (const sku of skuFolders) {
    // Resolve the folder name against an existing Product SKU (Req 9.2). The
    // match is case-sensitive and exact, consistent with SKU identity.
    const { data: product, error } = await supabase
      .from("products")
      .select("sku")
      .eq("sku", sku)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to look up SKU ${sku}: ${error.message}`);
    }
    if (!product) {
      skippedSkus.push({ sku, reason: "no matching product SKU" });
      console.warn(`  ⚠️  SKIP folder "${sku}" - no matching product SKU`);
      continue;
    }

    const folderAbs = join(sourceAbs, sku);
    const report = await ingestSku(supabase, sku, folderAbs);
    reports.push(report);

    const parts = [`uploaded ${report.uploaded.length}`];
    if (report.overLimit.length > 0) parts.push(`over-limit ${report.overLimit.length}`);
    if (report.invalid.length > 0) parts.push(`invalid ${report.invalid.length}`);
    console.log(`  ✅ ${sku}: ${parts.join(", ")}`);
    for (const inv of report.invalid) {
      console.log(`        ✗ ${inv.name} - ${inv.reason}`);
    }
    for (const ol of report.overLimit) {
      console.log(`        ↷ ${ol} skipped (exceeds ${MAX_IMAGES}-image limit)`);
    }
  }

  printSummary(reports, skippedSkus);
}

function printSummary(
  reports: SkuReport[],
  skippedSkus: { sku: string; reason: string }[],
): void {
  const totalUploaded = reports.reduce((n, r) => n + r.uploaded.length, 0);
  const totalInvalid = reports.reduce((n, r) => n + r.invalid.length, 0);
  const totalOverLimit = reports.reduce((n, r) => n + r.overLimit.length, 0);

  console.log("\n─────────────────────────────");
  console.log("  Ingestion summary");
  console.log("─────────────────────────────");
  console.log(`  SKUs processed:    ${reports.length}`);
  console.log(`  SKUs skipped:      ${skippedSkus.length}`);
  console.log(`  Images uploaded:   ${totalUploaded}`);
  console.log(`  Over-limit files:  ${totalOverLimit}`);
  console.log(`  Invalid files:     ${totalInvalid}`);
  console.log("─────────────────────────────");
}

main().catch((err: unknown) => {
  console.error("\n❌ Ingestion failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
