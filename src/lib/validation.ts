// Product / price validation (Req 4.2, 4.5–4.8, 7.3, 7.8, 8.5, 8.6).
//
// This module hosts the pure validators shared by the admin product
// management flow and the CSV bulk-price pipeline.
//
// Currently it provides `validatePriceValue` - the single price-value
// validator used by both the admin price editor (Req 7.3, 7.8) and the CSV
// import preview (Req 8.5, 8.6). The broader `validateProduct` field-constraint
// validator (Correctness Property 15) is implemented in its own task and added
// to this file alongside `validatePriceValue`.
//
// Validates: Correctness Property 17 (admin/CSV price-value validation).

/** Inclusive lower bound for any admin/CSV price value (Req 7.3, 7.8, 8.5, 8.6). */
export const PRICE_MIN = 0.01;
/** Inclusive upper bound for any admin/CSV price value (Req 7.3, 7.8, 8.5, 8.6). */
export const PRICE_MAX = 999999.99;

/**
 * Result of {@link validatePriceValue}. On success it carries the parsed
 * numeric value; on failure it carries a human-readable reason suitable for
 * surfacing in validation errors / row exclusion reports.
 */
export type PriceValidationResult =
  | { ok: true; value: number }
  | { ok: false; reason: string };

/**
 * Validate a single price value for the admin price editor and CSV import.
 *
 * Accepts the value if and only if it parses to a finite number within
 * 0.01–999,999.99 inclusive (Correctness Property 17). Inputs may be a number
 * or a string; strings must be a plain decimal (optionally signed) - values
 * with letters, currency symbols, thousands separators, or other non-numeric
 * characters are rejected as non-numeric (Req 7.8, 8.5, 8.6).
 *
 * Empty / whitespace-only strings are rejected here as non-numeric. Callers
 * that treat an empty cell as "no value" (e.g. optional CSV bulk tiers, Req
 * 8.6) MUST handle the empty case before calling this function.
 *
 * Pure function: deterministic, no side effects.
 */
export function validatePriceValue(input: number | string): PriceValidationResult {
  let value: number;

  if (typeof input === "number") {
    value = input;
  } else {
    const trimmed = input.trim();
    if (trimmed === "") {
      return { ok: false, reason: "price value is required" };
    }
    // Only plain decimal numbers (optionally signed) are numeric here.
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return { ok: false, reason: `"${input}" is not a valid number` };
    }
    value = Number(trimmed);
  }

  if (Number.isNaN(value) || !Number.isFinite(value)) {
    return { ok: false, reason: `"${input}" is not a valid number` };
  }

  if (value < PRICE_MIN || value > PRICE_MAX) {
    return {
      ok: false,
      reason: `${value} is outside the allowed range ${PRICE_MIN}–${PRICE_MAX}`,
    };
  }

  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// Product field-constraint validation (Correctness Property 15).
//
// Validates a candidate Product against the data-model field constraints from
// Req 4.2, 4.5, 4.6, 4.7, 4.8. This is distinct from `validatePriceValue`
// above: the monetary upper bound here is the data-model bound
// 999,999,999.99 (Req 4.2), NOT the admin/CSV price-edit bound 999,999.99
// (Req 7.3/7.8/8.5/8.6) enforced by `validatePriceValue`. Both bounds are
// intentionally kept side by side.
// ---------------------------------------------------------------------------

import type { CollectionCode, PersonalisationType } from "@/lib/collections";

/** Inclusive lower bound for every Product monetary field (Req 4.2). */
export const PRODUCT_MONETARY_MIN = 0;
/** Inclusive upper bound for every Product monetary field (Req 4.2). */
export const PRODUCT_MONETARY_MAX = 999999999.99;
/** Minimum MOQ - integers of 1 or greater (Req 4.2). */
export const MOQ_MIN = 1;
/** Inclusive wow_factor bounds - integers 1–10 (Req 4.2). */
export const WOW_FACTOR_MIN = 1;
export const WOW_FACTOR_MAX = 10;
/** Inclusive lead-time bounds - 0–365 business days (Req 4.2). */
export const LEAD_TIME_MIN = 0;
export const LEAD_TIME_MAX = 365;
/** Minimum sort order - non-negative integers (Req 4.2). */
export const SORT_ORDER_MIN = 0;

/** The complete set of valid collection codes A–K (Req 4.5, 4.6). */
export const COLLECTION_CODES: readonly CollectionCode[] = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K",
];

/** The complete set of valid personalisation types (Req 4.7, 4.8). */
export const PERSONALISATION_TYPES: readonly PersonalisationType[] = [
  "laser_engrave", "embroidery", "print", "deboss",
];

/** A single field-level validation failure. */
export interface ProductValidationError {
  /** The candidate field that failed validation. */
  field: string;
  /** Human-readable explanation of why the field is invalid. */
  reason: string;
}

/**
 * Result of {@link validateProduct}: `{ ok: true }` when every constraint
 * holds, otherwise `{ ok: false, errors }` listing each violated constraint.
 */
export type ProductValidationResult =
  | { ok: true }
  | { ok: false; errors: ProductValidationError[] };

/**
 * Candidate shape accepted by {@link validateProduct}. Field types are widened
 * (e.g. `collectionCode: string`, `personalisationTypes: readonly string[]`)
 * so that arbitrary/untrusted input can be validated rather than assumed valid.
 * The single-unit `price` is required; the remaining monetary fields and
 * `leadTime` are optional/nullable, mirroring the `Product` data model.
 */
export interface ProductValidationCandidate {
  price?: number;
  priceBulk25?: number | null;
  priceBulk100?: number | null;
  personalisationBasePrice?: number | null;
  personalisationPremiumPrice?: number | null;
  moq?: number;
  wowFactor?: number;
  leadTime?: number | null;
  sortOrder?: number;
  collectionCode?: string;
  personalisationTypes?: readonly string[];
}

/** True when `value` is a finite number (rejects NaN and ±Infinity). */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Validate a candidate Product against the data-model field constraints
 * (Correctness Property 15). Returns `{ ok: true }` if and only if ALL of the
 * following hold; otherwise returns the full list of violations:
 *
 * - every monetary field (price, priceBulk25, priceBulk100,
 *   personalisationBasePrice, personalisationPremiumPrice) is within
 *   0.00–999,999,999.99 inclusive (Req 4.2); the four bulk/personalisation
 *   fields may be null/undefined (not defined) and are skipped when so;
 * - MOQ is an integer ≥ 1 (Req 4.2);
 * - wow_factor is an integer within 1–10 inclusive (Req 4.2);
 * - lead time, when present, is within 0–365 inclusive (Req 4.2);
 * - sort order is a non-negative integer (Req 4.2);
 * - collection code is one of {A–K} (Req 4.5, 4.6);
 * - every personalisation type is one of
 *   {laser_engrave, embroidery, print, deboss} (Req 4.7, 4.8).
 *
 * Pure function: deterministic, no side effects.
 */
export function validateProduct(
  candidate: ProductValidationCandidate,
): ProductValidationResult {
  const errors: ProductValidationError[] = [];

  // --- Monetary fields (Req 4.2) -------------------------------------------
  const checkMonetary = (
    field: string,
    value: number | null | undefined,
    required: boolean,
  ): void => {
    if (value === null || value === undefined) {
      if (required) {
        errors.push({ field, reason: `${field} is required` });
      }
      return; // optional field not defined → valid, skip
    }
    if (!isFiniteNumber(value)) {
      errors.push({ field, reason: `${field} must be a finite number` });
      return;
    }
    if (value < PRODUCT_MONETARY_MIN || value > PRODUCT_MONETARY_MAX) {
      errors.push({
        field,
        reason: `${field} (${value}) is outside the allowed range ${PRODUCT_MONETARY_MIN}–${PRODUCT_MONETARY_MAX}`,
      });
    }
  };

  checkMonetary("price", candidate.price, true);
  checkMonetary("priceBulk25", candidate.priceBulk25, false);
  checkMonetary("priceBulk100", candidate.priceBulk100, false);
  checkMonetary("personalisationBasePrice", candidate.personalisationBasePrice, false);
  checkMonetary("personalisationPremiumPrice", candidate.personalisationPremiumPrice, false);

  // --- MOQ: integer ≥ 1 (Req 4.2) ------------------------------------------
  if (!isFiniteNumber(candidate.moq)) {
    errors.push({ field: "moq", reason: "moq is required and must be a finite number" });
  } else if (!Number.isInteger(candidate.moq) || candidate.moq < MOQ_MIN) {
    errors.push({ field: "moq", reason: `moq (${candidate.moq}) must be an integer ≥ ${MOQ_MIN}` });
  }

  // --- wow_factor: integer 1–10 (Req 4.2) ----------------------------------
  if (!isFiniteNumber(candidate.wowFactor)) {
    errors.push({ field: "wowFactor", reason: "wowFactor is required and must be a finite number" });
  } else if (
    !Number.isInteger(candidate.wowFactor) ||
    candidate.wowFactor < WOW_FACTOR_MIN ||
    candidate.wowFactor > WOW_FACTOR_MAX
  ) {
    errors.push({
      field: "wowFactor",
      reason: `wowFactor (${candidate.wowFactor}) must be an integer within ${WOW_FACTOR_MIN}–${WOW_FACTOR_MAX}`,
    });
  }

  // --- lead time: when present, 0–365 (Req 4.2) ----------------------------
  if (candidate.leadTime !== null && candidate.leadTime !== undefined) {
    if (!isFiniteNumber(candidate.leadTime)) {
      errors.push({ field: "leadTime", reason: "leadTime must be a finite number when present" });
    } else if (candidate.leadTime < LEAD_TIME_MIN || candidate.leadTime > LEAD_TIME_MAX) {
      errors.push({
        field: "leadTime",
        reason: `leadTime (${candidate.leadTime}) must be within ${LEAD_TIME_MIN}–${LEAD_TIME_MAX}`,
      });
    }
  }

  // --- sort order: non-negative integer (Req 4.2) --------------------------
  if (!isFiniteNumber(candidate.sortOrder)) {
    errors.push({ field: "sortOrder", reason: "sortOrder is required and must be a finite number" });
  } else if (!Number.isInteger(candidate.sortOrder) || candidate.sortOrder < SORT_ORDER_MIN) {
    errors.push({
      field: "sortOrder",
      reason: `sortOrder (${candidate.sortOrder}) must be a non-negative integer`,
    });
  }

  // --- collection code in {A–K} (Req 4.5, 4.6) -----------------------------
  if (candidate.collectionCode === undefined || candidate.collectionCode === null) {
    errors.push({ field: "collectionCode", reason: "collectionCode is required" });
  } else if (!COLLECTION_CODES.includes(candidate.collectionCode as CollectionCode)) {
    errors.push({
      field: "collectionCode",
      reason: `collectionCode "${candidate.collectionCode}" is not one of {${COLLECTION_CODES.join(", ")}}`,
    });
  }

  // --- personalisation types subset (Req 4.7, 4.8) -------------------------
  if (candidate.personalisationTypes !== undefined && candidate.personalisationTypes !== null) {
    if (!Array.isArray(candidate.personalisationTypes)) {
      errors.push({ field: "personalisationTypes", reason: "personalisationTypes must be an array" });
    } else {
      for (const type of candidate.personalisationTypes) {
        if (!PERSONALISATION_TYPES.includes(type as PersonalisationType)) {
          errors.push({
            field: "personalisationTypes",
            reason: `personalisation type "${type}" is not one of {${PERSONALISATION_TYPES.join(", ")}}`,
          });
        }
      }
    }
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
