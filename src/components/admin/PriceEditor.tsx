"use client";

// PriceEditor - client drawer editor for one product's fields, the five price
// fields, and its images (Req 7.2, 7.3, 7.8; image management via Req 9).
//
// Behaviour:
//   • Edits descriptive fields (name, tagline, description, materials,
//     dimensions, weight, lead time, MOQ) and the five monetary fields
//     (single-unit price, bulk 25+, bulk 100+, personalisation base/premium).
//   • Client-side price validation matches the admin/CSV bound 0.01–999,999.99
//     by reusing the shared `validatePriceValue` (Req 7.3, 7.8). The
//     single-unit price is required; the four others may be cleared (→ null).
//   • Saves via `PATCH /api/products/[id]` sending ONLY changed fields, so an
//     untouched placeholder price is never re-submitted. Server-side validation
//     and uniqueness rules still apply (Req 7.2, 7.7, 7.8).
//   • Surfaces inline validation errors and a transient save confirmation
//     (Req 7.2, 7.3).
//   • Hosts the `ImageUploader` for this product on an Images tab (Req 9).
//
// Same-origin fetches send the `nv_admin_session` cookie automatically.
import * as React from "react";
import { Check, Loader2 } from "lucide-react";

import { ImageUploader } from "@/components/admin/ImageUploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Product } from "@/lib/products";
import { PRICE_MAX, PRICE_MIN, validatePriceValue } from "@/lib/validation";
import { cn } from "@/lib/utils";

export interface PriceEditorProps {
  /** The product being edited. */
  product: Product;
  /** Called with the updated product after a successful save. */
  onSaved?: (updated: Product) => void;
}

/** The five admin-editable monetary fields, paired with their PATCH key. */
const PRICE_FIELDS = [
  { key: "price", label: "Single-unit price", required: true },
  { key: "priceBulk25", label: "Bulk price (25+)", required: false },
  { key: "priceBulk100", label: "Bulk price (100+)", required: false },
  { key: "personalisationBasePrice", label: "Personalisation base", required: false },
  { key: "personalisationPremiumPrice", label: "Personalisation premium", required: false },
] as const;

type PriceKey = (typeof PRICE_FIELDS)[number]["key"];

/** Editable descriptive (non-price) fields, paired with their PATCH key. */
const TEXT_FIELDS = [
  { key: "name", label: "Name", kind: "text" },
  { key: "tagline", label: "Tagline", kind: "text" },
  { key: "description", label: "Description", kind: "textarea" },
  { key: "materials", label: "Materials", kind: "text" },
  { key: "dimensions", label: "Dimensions", kind: "text" },
  { key: "weight", label: "Weight", kind: "text" },
  { key: "leadTime", label: "Lead time (days)", kind: "int" },
  { key: "moq", label: "MOQ", kind: "int" },
] as const;

type TextKey = (typeof TEXT_FIELDS)[number]["key"];

/** Convert a nullable number into its initial string form for an input. */
function numToStr(value: number | null): string {
  return value === null || value === undefined ? "" : String(value);
}

export function PriceEditor({ product, onSaved }: PriceEditorProps) {
  // Initial values, captured once per product so we can diff against them.
  const initialPrices = React.useMemo<Record<PriceKey, string>>(
    () => ({
      price: numToStr(product.price),
      priceBulk25: numToStr(product.priceBulk25),
      priceBulk100: numToStr(product.priceBulk100),
      personalisationBasePrice: numToStr(product.personalisationBasePrice),
      personalisationPremiumPrice: numToStr(product.personalisationPremiumPrice),
    }),
    [product],
  );

  const initialText = React.useMemo<Record<TextKey, string>>(
    () => ({
      name: product.name ?? "",
      tagline: product.tagline ?? "",
      description: product.description ?? "",
      materials: product.materials ?? "",
      dimensions: product.dimensions ?? "",
      weight: product.weight ?? "",
      leadTime: numToStr(product.leadTime),
      moq: numToStr(product.moq),
    }),
    [product],
  );

  const [prices, setPrices] = React.useState<Record<PriceKey, string>>(initialPrices);
  const [text, setText] = React.useState<Record<TextKey, string>>(initialText);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);

  // Re-seed state if the editor is reused for a different product.
  React.useEffect(() => {
    setPrices(initialPrices);
    setText(initialText);
    setFieldErrors({});
    setFormError(null);
    setSaved(false);
  }, [initialPrices, initialText]);

  /** Validate the form and build a PATCH body of ONLY changed fields. */
  function buildChangedBody(): { body: Record<string, unknown>; errors: Record<string, string> } {
    const errors: Record<string, string> = {};
    const body: Record<string, unknown> = {};

    // --- Price fields (Req 7.3, 7.8) ---------------------------------------
    for (const { key, label, required } of PRICE_FIELDS) {
      const raw = prices[key].trim();
      const initial = initialPrices[key].trim();

      if (raw === "") {
        if (required) {
          errors[key] = `${label} is required.`;
        } else if (raw !== initial) {
          // Cleared an optional tier → send null.
          body[key] = null;
        }
        continue;
      }

      const result = validatePriceValue(raw);
      if (!result.ok) {
        errors[key] = `${label} must be a number between ${PRICE_MIN} and ${PRICE_MAX}.`;
        continue;
      }
      if (raw !== initial) {
        body[key] = result.value;
      }
    }

    // --- Text / numeric fields ---------------------------------------------
    for (const { key, label, kind } of TEXT_FIELDS) {
      const raw = text[key].trim();
      const initial = initialText[key].trim();
      if (raw === initial) continue;

      if (kind === "int") {
        if (raw === "") {
          if (key === "moq") {
            errors[key] = "MOQ is required.";
            continue;
          }
          body[key] = null; // lead time can be cleared
          continue;
        }
        if (!/^\d+$/.test(raw)) {
          errors[key] = `${label} must be a whole number.`;
          continue;
        }
        const n = Number(raw);
        if (key === "moq" && n < 1) {
          errors[key] = "MOQ must be at least 1.";
          continue;
        }
        if (key === "leadTime" && (n < 0 || n > 365)) {
          errors[key] = "Lead time must be between 0 and 365 days.";
          continue;
        }
        body[key] = n;
      } else {
        // Text fields: empty string clears optional fields to null, except name.
        if (raw === "" && key === "name") {
          errors[key] = "Name is required.";
          continue;
        }
        body[key] = raw === "" ? null : raw;
      }
    }

    return { body, errors };
  }

  const handleSave = async () => {
    setFormError(null);
    setSaved(false);

    const { body, errors } = buildChangedBody();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError("Please fix the highlighted fields and try again.");
      return;
    }
    if (Object.keys(body).length === 0) {
      setFormError("No changes to save.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        product?: Product;
        error?: string;
      };

      if (!res.ok) {
        setFormError(data.error ?? "The update could not be saved.");
        return;
      }

      setSaved(true);
      if (data.product) {
        onSaved?.(data.product);
      }
      // Hide the confirmation after a short delay.
      window.setTimeout(() => setSaved(false), 2500);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const setPrice = (key: PriceKey, value: string) =>
    setPrices((prev) => ({ ...prev, [key]: value }));
  const setTextField = (key: TextKey, value: string) =>
    setText((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[#EDE9E3] px-1 pb-3">
        <p className="font-(--font-space-grotesk) text-xs uppercase tracking-wide text-[#C4A35A]">
          {product.sku}
        </p>
        <h2 className="text-lg font-semibold text-[#1A1A2E]">{product.name}</h2>
      </div>

      <Tabs defaultValue="prices" className="mt-3 flex-1">
        <TabsList className="bg-[#F5F0E8]">
          <TabsTrigger value="prices">Prices</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="images">Images</TabsTrigger>
        </TabsList>

        {/* ---- Prices ---- */}
        <TabsContent value="prices" className="mt-4 flex flex-col gap-4">
          {PRICE_FIELDS.map(({ key, label, required }) => (
            <div key={key} className="flex flex-col gap-1.5">
              <label htmlFor={`pe-${key}`} className="text-sm font-medium text-[#1A1A2E]">
                {label}
                {required && <span className="text-destructive"> *</span>}
              </label>
              <Input
                id={`pe-${key}`}
                inputMode="decimal"
                placeholder={required ? "e.g. 1499.00" : "Leave blank for none"}
                value={prices[key]}
                onChange={(e) => setPrice(key, e.target.value)}
                aria-invalid={fieldErrors[key] ? true : undefined}
                className="font-(--font-space-grotesk)"
              />
              {fieldErrors[key] && (
                <p className="text-xs text-destructive">{fieldErrors[key]}</p>
              )}
            </div>
          ))}
          <p className="text-xs text-[#1A1A2E]/50">
            Prices must be between ₹{PRICE_MIN} and ₹{PRICE_MAX}.
          </p>
        </TabsContent>

        {/* ---- Details ---- */}
        <TabsContent value="details" className="mt-4 flex flex-col gap-4">
          {TEXT_FIELDS.map(({ key, label, kind }) => (
            <div key={key} className="flex flex-col gap-1.5">
              <label htmlFor={`pe-${key}`} className="text-sm font-medium text-[#1A1A2E]">
                {label}
              </label>
              {kind === "textarea" ? (
                <textarea
                  id={`pe-${key}`}
                  rows={4}
                  value={text[key]}
                  onChange={(e) => setTextField(key, e.target.value)}
                  aria-invalid={fieldErrors[key] ? true : undefined}
                  className={cn(
                    "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none",
                    "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    fieldErrors[key] && "border-destructive",
                  )}
                />
              ) : (
                <Input
                  id={`pe-${key}`}
                  inputMode={kind === "int" ? "numeric" : "text"}
                  value={text[key]}
                  onChange={(e) => setTextField(key, e.target.value)}
                  aria-invalid={fieldErrors[key] ? true : undefined}
                />
              )}
              {fieldErrors[key] && (
                <p className="text-xs text-destructive">{fieldErrors[key]}</p>
              )}
            </div>
          ))}
        </TabsContent>

        {/* ---- Images ---- */}
        <TabsContent value="images" className="mt-4">
          <ImageUploader
            sku={product.sku}
            productName={product.name}
            initialImages={
              product.imageUrl
                ? [product.imageUrl, ...product.galleryImages]
                : [...product.galleryImages]
            }
          />
        </TabsContent>
      </Tabs>

      <Separator className="my-4 bg-[#EDE9E3]" />

      {formError && (
        <p
          role="alert"
          aria-live="polite"
          className="mb-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {formError}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        {saved ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#10B981]">
            <Check className="size-4" /> Saved
          </span>
        ) : (
          <span aria-hidden className="text-sm text-transparent">
            placeholder
          </span>
        )}
        <Button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="bg-[#1A1A2E] text-white hover:bg-[#1A1A2E]/90"
        >
          {saving ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Saving…
            </>
          ) : (
            "Save changes"
          )}
        </Button>
      </div>
    </div>
  );
}

export default PriceEditor;
