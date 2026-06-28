// CSV bulk-price export/import pipeline (Req 8).
//
// This module is a set of pure functions that power the admin CSV price
// workflow (Components → PriceEditor):
//   - `exportPriceCsv`   - serialise products to a price CSV (Req 8.1).
//   - `parsePriceCsv`    - parse + header-validate an uploaded CSV (Req 8.3).
//   - `buildPricePreview`- match SKUs, validate values, and produce a
//                          non-mutating change preview (Req 8.2, 8.4–8.7, 8.9).
//
// Validates: Correctness Properties 18, 19.
import type { Product } from "@/lib/products";
import { validatePriceValue } from "@/lib/validation";

/** Exact, case-sensitive header row required for every price CSV (Req 8.1, 8.3). */
export const PRICE_CSV_HEADER = "sku,price,price_bulk_25,price_bulk_100";

/**
 * A single parsed CSV data row. Field values are kept as raw (trimmed) strings
 * so validation can run downstream in {@link buildPricePreview}. `rowNumber`
 * is the 1-based position of the row among the data rows (the first row after
 * the header is row 1).
 */
export interface PriceCsvRow {
  rowNumber: number;
  sku: string;
  price: string;
  priceBulk25: string;
  priceBulk100: string;
}

/**
 * Result of {@link parsePriceCsv}. When the header is missing or wrong the
 * entire file is rejected with `ok: false` and no rows (Req 8.3).
 */
export type ParseResult =
  | { ok: true; rows: PriceCsvRow[] }
  | { ok: false; error: string };

/** A valid, applicable change: current vs proposed price values (Req 8.7). */
export interface PreviewRow {
  rowNumber: number;
  sku: string;
  productId: string;
  currentPrice: number;
  proposedPrice: number;
  currentPriceBulk25: number | null;
  proposedPriceBulk25: number | null;
  currentPriceBulk100: number | null;
  proposedPriceBulk100: number | null;
}

/** A row excluded from the applied changes, reported with its row number (Req 8.4–8.6). */
export interface ExcludedRow {
  rowNumber: number;
  sku: string;
  reason: string;
}

/**
 * The full change preview. Invariant (Req 8.7 / Property 19):
 * `preview.length + excluded.length === totalRows`.
 */
export interface PricePreview {
  preview: PreviewRow[];
  excluded: ExcludedRow[];
  totalRows: number;
}

// ---------------------------------------------------------------------------
// CSV serialisation helpers
// ---------------------------------------------------------------------------

/**
 * Escape a single CSV field. Fields containing a comma, double quote, or
 * newline are wrapped in double quotes with embedded quotes doubled, per the
 * usual CSV convention. Plain alphanumeric SKUs and numeric prices pass
 * through unchanged, keeping the export human-readable.
 */
function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Serialise a price number for the CSV. Uses the value's natural decimal
 * representation so it round-trips back to the same number via `Number(...)`
 * (Property 18).
 */
function serialisePrice(value: number): string {
  return String(value);
}

/** Serialise an optional bulk price; `null`/`undefined` becomes an empty cell (Req 8.1). */
function serialiseBulk(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : serialisePrice(value);
}

/**
 * Produce a UTF-8 price CSV: the exact header `sku,price,price_bulk_25,
 * price_bulk_100` followed by one row per product, leaving the bulk columns
 * empty for products without a defined bulk tier (Req 8.1).
 *
 * Pure function: deterministic, no side effects.
 *
 * Validates: Requirements 8.1 (Correctness Property 18).
 */
export function exportPriceCsv(products: Product[]): string {
  const lines = [PRICE_CSV_HEADER];
  for (const p of products) {
    lines.push(
      [
        escapeCsvField(p.sku),
        escapeCsvField(serialisePrice(p.price)),
        escapeCsvField(serialiseBulk(p.priceBulk25)),
        escapeCsvField(serialiseBulk(p.priceBulk100)),
      ].join(","),
    );
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// CSV parsing helpers
// ---------------------------------------------------------------------------

/**
 * Split raw CSV text into physical lines, tolerating both `\n` and `\r\n`
 * line endings and discarding a trailing empty line (from a terminating
 * newline).
 */
function splitLines(text: string): string[] {
  const normalised = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalised.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

/**
 * Parse one CSV line into its fields, honouring double-quoted fields with
 * embedded (doubled) quotes. SKUs and prices never contain newlines, so
 * line-by-line parsing is sufficient here.
 */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

/**
 * Parse price CSV text. The header must be exactly `sku,price,price_bulk_25,
 * price_bulk_100` in that order; if it is missing or different the ENTIRE file
 * is rejected and no rows are returned (Req 8.3). Otherwise every non-blank
 * data row is parsed, preserving its 1-based data-row number.
 *
 * Pure function: deterministic, no side effects.
 *
 * Validates: Requirements 8.3 (Correctness Property 19).
 */
export function parsePriceCsv(text: string): ParseResult {
  const lines = splitLines(text);

  if (lines.length === 0) {
    return {
      ok: false,
      error: `Missing header row. Expected "${PRICE_CSV_HEADER}".`,
    };
  }

  // The header must match exactly and case-sensitively, in column order.
  if (lines[0] !== PRICE_CSV_HEADER) {
    return {
      ok: false,
      error: `Invalid header row. Expected "${PRICE_CSV_HEADER}" but found "${lines[0]}".`,
    };
  }

  const rows: PriceCsvRow[] = [];
  let rowNumber = 0;
  for (let i = 1; i < lines.length; i++) {
    // Skip fully blank lines so they do not become spurious data rows.
    if (lines[i].trim() === "") {
      continue;
    }
    rowNumber += 1;
    const fields = parseCsvLine(lines[i]);
    rows.push({
      rowNumber,
      sku: (fields[0] ?? "").trim(),
      price: (fields[1] ?? "").trim(),
      priceBulk25: (fields[2] ?? "").trim(),
      priceBulk100: (fields[3] ?? "").trim(),
    });
  }

  return { ok: true, rows };
}

// ---------------------------------------------------------------------------
// Validation + preview
// ---------------------------------------------------------------------------

type CellResult =
  | { ok: true; value: number | null }
  | { ok: false; reason: string };

/**
 * Validate a single price cell, delegating the numeric/range check to the
 * shared {@link validatePriceValue} validator (Correctness Property 17) so the
 * CSV import and the admin price editor enforce identical rules (Req 8.5, 8.6).
 *
 * - When `required` is true, an empty cell is invalid (the single-unit price
 *   is mandatory, Req 8.5).
 * - When `required` is false, an empty cell is valid and yields `null` - the
 *   product has no bulk tier in this column / it is left unchanged (Req 8.6);
 *   a non-empty cell is validated against the same 0.01–999,999.99 range.
 */
function validatePriceCell(
  raw: string,
  required: boolean,
  label: string,
): CellResult {
  if (raw === "") {
    if (required) {
      return { ok: false, reason: `${label} is required` };
    }
    return { ok: true, value: null };
  }

  const result = validatePriceValue(raw);
  if (!result.ok) {
    return { ok: false, reason: `${label} ${result.reason}` };
  }
  return { ok: true, value: result.value };
}

/**
 * Build a non-mutating change preview from parsed CSV rows and the current
 * products (Req 8.2, 8.4–8.7, 8.9).
 *
 * For each data row:
 *   - The `sku` must match an existing product exactly and case-sensitively
 *     (Req 8.2); unmatched SKUs are excluded and reported with their row
 *     number (Req 8.4).
 *   - The `price` (required) and any non-empty `price_bulk_25` /
 *     `price_bulk_100` must validate within 0.01–999,999.99; invalid values
 *     are excluded and reported with their row number (Req 8.5, 8.6).
 *   - Valid rows produce a preview entry pairing each product's current value
 *     with the proposed value (Req 8.7).
 *
 * Guarantees `preview.length + excluded.length === totalRows` and never
 * mutates any product (Req 8.9 / Property 19).
 *
 * Pure function: deterministic, no side effects.
 *
 * Validates: Requirements 8.2, 8.4, 8.5, 8.6, 8.7, 8.9 (Correctness Property 19).
 */
export function buildPricePreview(
  rows: PriceCsvRow[],
  products: Product[],
): PricePreview {
  const bySku = new Map<string, Product>();
  for (const product of products) {
    // Case-sensitive exact match keyed by SKU (Req 8.2).
    bySku.set(product.sku, product);
  }

  const preview: PreviewRow[] = [];
  const excluded: ExcludedRow[] = [];

  for (const row of rows) {
    const product = bySku.get(row.sku);
    if (!product) {
      excluded.push({
        rowNumber: row.rowNumber,
        sku: row.sku,
        reason: `SKU "${row.sku}" does not match any existing product`,
      });
      continue;
    }

    const priceResult = validatePriceCell(row.price, true, "price");
    if (!priceResult.ok) {
      excluded.push({ rowNumber: row.rowNumber, sku: row.sku, reason: priceResult.reason });
      continue;
    }

    const bulk25Result = validatePriceCell(row.priceBulk25, false, "price_bulk_25");
    if (!bulk25Result.ok) {
      excluded.push({ rowNumber: row.rowNumber, sku: row.sku, reason: bulk25Result.reason });
      continue;
    }

    const bulk100Result = validatePriceCell(row.priceBulk100, false, "price_bulk_100");
    if (!bulk100Result.ok) {
      excluded.push({ rowNumber: row.rowNumber, sku: row.sku, reason: bulk100Result.reason });
      continue;
    }

    preview.push({
      rowNumber: row.rowNumber,
      sku: row.sku,
      productId: product.id,
      currentPrice: product.price,
      // `price` is required, so a valid result always carries a number here.
      proposedPrice: priceResult.value as number,
      currentPriceBulk25: product.priceBulk25,
      proposedPriceBulk25: bulk25Result.value,
      currentPriceBulk100: product.priceBulk100,
      proposedPriceBulk100: bulk100Result.value,
    });
  }

  return { preview, excluded, totalRows: rows.length };
}
