"use client";

// ProductManager - admin product list, flag toggles, price editing, and CSV
// bulk price import/export (Req 7.1, 7.4, 7.5, 7.6, 8.1–8.9).
//
// Behaviour:
//   • Renders ALL products including inactive ones; inactive rows carry a clear
//     visual indicator (Req 7.1). Columns: SKU, Name, Collection, single-unit
//     price, flag toggles, and an Edit action.
//   • Search (SKU/name) + collection filter narrow the list client-side.
//   • is_active / is_bestseller / is_new toggles persist via
//     `PATCH /api/products/[id]` and show a transient save confirmation
//     (Req 7.4, 7.5, 7.6).
//   • Edit opens the `PriceEditor` drawer (fields + the five prices, images).
//   • CSV section: "Export CSV" downloads `GET /api/products?export=csv`
//     (Req 8.1); uploading a CSV calls `mode=csv-preview` then renders a
//     current-vs-proposed change preview with the excluded-row count, and a
//     Confirm button applies it via `mode=csv-apply` (Req 8.2–8.9).
//   • A logout control DELETEs `/api/auth` then returns to the login page
//     (Req 6.6).
//
// Same-origin fetches send the `nv_admin_session` cookie automatically.
import * as React from "react";
import {
  Check,
  Download,
  Loader2,
  LogOut,
  Search,
  Upload,
} from "lucide-react";

import { PriceEditor } from "@/components/admin/PriceEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { COLLECTIONS } from "@/lib/collections";
import type { Product } from "@/lib/products";
import { formatINR } from "@/lib/utils";
import { cn } from "@/lib/utils";

export interface ProductManagerProps {
  /** All products including inactive ones (Req 7.1). */
  products: Product[];
  /** The signed-in admin's email, shown in the header. */
  adminEmail?: string;
}

/** Toggleable boolean product flags (Req 7.4–7.6). */
type FlagKey = "isActive" | "isBestseller" | "isNew";

const FLAG_LABELS: Record<FlagKey, string> = {
  isActive: "Active",
  isBestseller: "Bestseller",
  isNew: "New",
};

/** Change-preview shapes mirrored from the `csv-preview` API response. */
interface PreviewRow {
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
interface ExcludedRow {
  rowNumber: number;
  sku: string;
  reason: string;
}
interface CsvPreviewResponse {
  preview: PreviewRow[];
  excluded: ExcludedRow[];
  excludedCount: number;
  totalRows: number;
  error?: string;
}

/** Render a nullable price cell. */
function priceCell(value: number | null): string {
  return value === null || value === undefined ? "-" : formatINR(value);
}

export function ProductManager({ products, adminEmail }: ProductManagerProps) {
  const [items, setItems] = React.useState<Product[]>(products);
  const [search, setSearch] = React.useState("");
  const [collectionFilter, setCollectionFilter] = React.useState<string>("all");
  const [editing, setEditing] = React.useState<Product | null>(null);

  // Per-row toggle status keyed by `${id}:${flag}` for save confirmation.
  const [toggleStatus, setToggleStatus] = React.useState<
    Record<string, "saving" | "saved" | "error">
  >({});

  // CSV import state.
  const [csvFile, setCsvFile] = React.useState<File | null>(null);
  const [csvPreview, setCsvPreview] = React.useState<CsvPreviewResponse | null>(null);
  const [csvBusy, setCsvBusy] = React.useState(false);
  const [csvError, setCsvError] = React.useState<string | null>(null);
  const [csvSuccess, setCsvSuccess] = React.useState<string | null>(null);
  const csvInputRef = React.useRef<HTMLInputElement>(null);

  const [loggingOut, setLoggingOut] = React.useState(false);

  // --- Filtering (search + collection) -------------------------------------
  const filtered = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((p) => {
      if (collectionFilter !== "all" && p.collectionCode !== collectionFilter) {
        return false;
      }
      if (term === "") return true;
      return (
        p.sku.toLowerCase().includes(term) ||
        p.name.toLowerCase().includes(term)
      );
    });
  }, [items, search, collectionFilter]);

  // --- Flag toggles (Req 7.4, 7.5, 7.6) ------------------------------------
  const toggleFlag = async (product: Product, flag: FlagKey) => {
    const statusKey = `${product.id}:${flag}`;
    const nextValue = !product[flag];

    setToggleStatus((s) => ({ ...s, [statusKey]: "saving" }));
    try {
      const res = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [flag]: nextValue }),
      });

      if (!res.ok) {
        setToggleStatus((s) => ({ ...s, [statusKey]: "error" }));
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { product?: Product };
      setItems((prev) =>
        prev.map((p) =>
          p.id === product.id
            ? data.product ?? { ...p, [flag]: nextValue }
            : p,
        ),
      );
      setToggleStatus((s) => ({ ...s, [statusKey]: "saved" }));
      window.setTimeout(() => {
        setToggleStatus((s) => {
          const copy = { ...s };
          delete copy[statusKey];
          return copy;
        });
      }, 2000);
    } catch {
      setToggleStatus((s) => ({ ...s, [statusKey]: "error" }));
    }
  };

  // --- Reflect a saved edit back into the list -----------------------------
  const handleSaved = (updated: Product) => {
    setItems((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setEditing((cur) => (cur && cur.id === updated.id ? updated : cur));
  };

  // --- CSV preview (Req 8.2–8.7) -------------------------------------------
  const handleCsvSelected = async (file: File) => {
    setCsvError(null);
    setCsvSuccess(null);
    setCsvPreview(null);
    setCsvFile(file);
    setCsvBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/products?mode=csv-preview", {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as CsvPreviewResponse;
      if (!res.ok) {
        setCsvError(data.error ?? "The CSV file could not be processed.");
        setCsvFile(null);
        return;
      }
      setCsvPreview(data);
    } catch {
      setCsvError("Unable to upload the CSV file. Please try again.");
      setCsvFile(null);
    } finally {
      setCsvBusy(false);
    }
  };

  // --- CSV apply (Req 8.8) -------------------------------------------------
  const applyCsv = async () => {
    if (!csvFile) return;
    setCsvError(null);
    setCsvBusy(true);
    try {
      const form = new FormData();
      form.append("file", csvFile);
      const res = await fetch("/api/products?mode=csv-apply", {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as {
        applied?: number;
        excludedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setCsvError(data.error ?? "The price changes could not be applied.");
        return;
      }

      // Refresh the list so the table reflects the applied prices.
      await refreshProducts();
      setCsvSuccess(
        `Applied ${data.applied ?? 0} price update${
          (data.applied ?? 0) === 1 ? "" : "s"
        }.` +
          (data.excludedCount
            ? ` ${data.excludedCount} row${data.excludedCount === 1 ? "" : "s"} were excluded.`
            : ""),
      );
      setCsvPreview(null);
      setCsvFile(null);
      if (csvInputRef.current) csvInputRef.current.value = "";
    } catch {
      setCsvError("Unable to apply the changes. Please try again.");
    } finally {
      setCsvBusy(false);
    }
  };

  const cancelCsv = () => {
    setCsvPreview(null);
    setCsvFile(null);
    setCsvError(null);
    if (csvInputRef.current) csvInputRef.current.value = "";
  };

  /** Re-fetch the full admin product list after a bulk apply. */
  const refreshProducts = async () => {
    try {
      const res = await fetch("/api/products", { method: "GET" });
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as { products?: Product[] };
      if (data.products) setItems(data.products);
    } catch {
      // Non-fatal: the success message still reflects the applied count.
    }
  };

  // --- Logout (Req 6.6) ----------------------------------------------------
  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth", { method: "DELETE" });
    } catch {
      // Ignore - we still redirect to the login page below.
    } finally {
      window.location.assign("/admin");
    }
  };

  const activeCount = items.filter((p) => p.isActive).length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header + logout */}
      <header className="flex flex-col gap-3 border-b border-[#EDE9E3] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-(--font-space-grotesk) text-sm uppercase tracking-wide text-[#C4A35A]">
            Neon Visuals
          </p>
          <h1 className="text-2xl font-semibold text-[#1A1A2E]">Product Dashboard</h1>
          <p className="mt-1 text-sm text-[#1A1A2E]/60">
            {items.length} product{items.length === 1 ? "" : "s"} · {activeCount} active
            {adminEmail ? ` · signed in as ${adminEmail}` : ""}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className="self-start border-[#EDE9E3] text-[#1A1A2E]"
        >
          {loggingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
          Log out
        </Button>
      </header>

      {/* CSV bulk price section (Req 8) */}
      <section className="mt-6 rounded-xl border border-[#EDE9E3] bg-[#FAFAF8] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1A1A2E]">Bulk price update</h2>
            <p className="text-sm text-[#1A1A2E]/60">
              Export current prices, edit the CSV, then upload to preview and apply changes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="border-[#C4A35A] text-[#1A1A2E]">
              <a href="/api/products?export=csv" download>
                <Download className="size-4" /> Export CSV
              </a>
            </Button>
            <Button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              disabled={csvBusy}
              className="bg-[#1A1A2E] text-white hover:bg-[#1A1A2E]/90"
            >
              {csvBusy && !csvPreview ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              Upload CSV
            </Button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleCsvSelected(file);
              }}
            />
          </div>
        </div>

        {csvError && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {csvError}
          </p>
        )}
        {csvSuccess && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-2 text-sm text-[#10B981]">
            <Check className="size-4" /> {csvSuccess}
          </p>
        )}

        {/* Change preview (Req 8.7) */}
        {csvPreview && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-[#1A1A2E]">
                <span className="font-medium">{csvPreview.preview.length}</span> change
                {csvPreview.preview.length === 1 ? "" : "s"} to apply ·{" "}
                <span className="font-medium">{csvPreview.excludedCount}</span> excluded ·{" "}
                {csvPreview.totalRows} total row{csvPreview.totalRows === 1 ? "" : "s"}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={cancelCsv}
                  disabled={csvBusy}
                  className="text-[#1A1A2E]"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => void applyCsv()}
                  disabled={csvBusy || csvPreview.preview.length === 0}
                  className="bg-[#10B981] text-white hover:bg-[#10B981]/90"
                >
                  {csvBusy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  Confirm &amp; apply
                </Button>
              </div>
            </div>

            <ScrollArea className="mt-3 max-h-72 rounded-lg border border-[#EDE9E3] bg-white">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F5F0E8]">
                    <TableHead>Row</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Bulk 25+</TableHead>
                    <TableHead>Bulk 100+</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {csvPreview.preview.map((row) => (
                    <TableRow key={`${row.productId}-${row.rowNumber}`}>
                      <TableCell className="text-[#1A1A2E]/60">{row.rowNumber}</TableCell>
                      <TableCell className="font-(--font-space-grotesk) text-[#1A1A2E]">
                        {row.sku}
                      </TableCell>
                      <TableCell>
                        <PriceChange from={row.currentPrice} to={row.proposedPrice} />
                      </TableCell>
                      <TableCell>
                        <PriceChange from={row.currentPriceBulk25} to={row.proposedPriceBulk25} />
                      </TableCell>
                      <TableCell>
                        <PriceChange from={row.currentPriceBulk100} to={row.proposedPriceBulk100} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>

            {csvPreview.excluded.length > 0 && (
              <div className="mt-3 rounded-lg border border-[#EDE9E3] bg-white p-3">
                <p className="text-sm font-medium text-[#1A1A2E]">
                  Excluded rows ({csvPreview.excluded.length})
                </p>
                <ul className="mt-2 space-y-1 text-xs text-[#1A1A2E]/70">
                  {csvPreview.excluded.map((ex) => (
                    <li key={`${ex.rowNumber}-${ex.sku}`}>
                      Row {ex.rowNumber} ({ex.sku || "-"}): {ex.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Search + collection filter */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#1A1A2E]/40" />
          <Input
            type="search"
            placeholder="Search by SKU or name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            aria-label="Search products"
          />
        </div>
        <Select value={collectionFilter} onValueChange={setCollectionFilter}>
          <SelectTrigger className="w-full sm:w-64" aria-label="Filter by collection">
            <SelectValue placeholder="All collections" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All collections</SelectItem>
            {COLLECTIONS.map((c) => (
              <SelectItem key={c.code} value={c.code}>
                {c.code} · {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Product table (Req 7.1) */}
      <div className="mt-4 overflow-hidden rounded-xl border border-[#EDE9E3] bg-white">
        <Table>
          <TableHeader>
            <TableRow className="bg-[#F5F0E8]">
              <TableHead>SKU</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Collection</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Flags</TableHead>
              <TableHead className="text-right">Edit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-sm text-[#1A1A2E]/50">
                  No products match the current search or filter.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((product) => (
                <TableRow
                  key={product.id}
                  className={cn(!product.isActive && "bg-[#F5F0E8]/40")}
                >
                  <TableCell className="font-(--font-space-grotesk) text-[#1A1A2E]">
                    {product.sku}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "font-medium text-[#1A1A2E]",
                          !product.isActive && "text-[#1A1A2E]/50 line-through",
                        )}
                      >
                        {product.name}
                      </span>
                      {!product.isActive && (
                        <Badge variant="outline" className="border-[#C4A35A]/50 text-[#1A1A2E]/60">
                          Inactive
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-[#1A1A2E]/70">
                    {product.collectionCode} · {product.collectionName}
                  </TableCell>
                  <TableCell className="font-(--font-space-grotesk) text-[#C4A35A]">
                    {formatINR(product.price)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(FLAG_LABELS) as FlagKey[]).map((flag) => {
                        const on = product[flag];
                        const status = toggleStatus[`${product.id}:${flag}`];
                        return (
                          <button
                            key={flag}
                            type="button"
                            onClick={() => void toggleFlag(product, flag)}
                            disabled={status === "saving"}
                            aria-pressed={on}
                            title={`Toggle ${FLAG_LABELS[flag]}`}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-60",
                              on
                                ? "border-[#1A1A2E] bg-[#1A1A2E] text-white"
                                : "border-[#EDE9E3] bg-white text-[#1A1A2E]/60 hover:border-[#C4A35A]",
                            )}
                          >
                            {status === "saving" && <Loader2 className="size-3 animate-spin" />}
                            {status === "saved" && <Check className="size-3 text-[#10B981]" />}
                            {FLAG_LABELS[flag]}
                          </button>
                        );
                      })}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(product)}
                      className="border-[#EDE9E3] text-[#1A1A2E]"
                    >
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Price/details/images editor drawer */}
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto p-6 sm:max-w-md"
        >
          <SheetHeader className="p-0">
            <SheetTitle className="sr-only">Edit product</SheetTitle>
            <SheetDescription className="sr-only">
              Edit product fields, prices, and images.
            </SheetDescription>
          </SheetHeader>
          {editing && (
            <PriceEditor key={editing.id} product={editing} onSaved={handleSaved} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Render a current → proposed price transition, highlighting the change. */
function PriceChange({ from, to }: { from: number | null; to: number | null }) {
  const changed = from !== to;
  return (
    <span className="font-(--font-space-grotesk) text-sm">
      <span className="text-[#1A1A2E]/50">{priceCell(from)}</span>
      <span className="mx-1 text-[#1A1A2E]/30">→</span>
      <span className={cn(changed ? "font-medium text-[#10B981]" : "text-[#1A1A2E]/50")}>
        {priceCell(to)}
      </span>
    </span>
  );
}

export default ProductManager;
