"use client";

// CollectionsMenu - client component (FIX 1: Header & navigation).
//
// A desktop dropdown MEGA-MENU triggered by the "Collections ▾" header item.
// When open it renders all 11 collections (A–K) in a two-column grid; each row
// shows a lucide icon (mapped from the collection code), the collection name,
// and an optional product count. Closing is handled on outside click, Escape,
// or selecting a collection.
//
// This component owns only the open/closed state of its own panel. It is used
// inside the desktop nav of `Header` and is hidden below the 1024px breakpoint
// (the parent controls visibility). Collection metadata has no `icon` field,
// so the code→icon mapping lives here (and is re-exported for `MobileNav`).
import * as React from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  Award,
  Contact,
  Cpu,
  Crown,
  Gift,
  GraduationCap,
  Handshake,
  HeartHandshake,
  Leaf,
  Package,
  PartyPopper,
  type LucideIcon,
} from "lucide-react";

import type { Collection, CollectionCode } from "@/lib/collections";
import { cn } from "@/lib/utils";

/**
 * Map each collection code (A–K) to a representative lucide icon. Lives here
 * because the static collection metadata does not carry an icon field. Shared
 * with `MobileNav` via the re-export below.
 */
export const COLLECTION_ICONS: Record<CollectionCode, LucideIcon> = {
  A: HeartHandshake, // Welcome & Onboarding
  B: Award, // Milestone & Work Anniversary
  C: Crown, // CEO & Leadership Recognition
  D: PartyPopper, // Festive & Seasonal
  E: Handshake, // Client Appreciation
  F: Package, // Experience Kits
  G: Cpu, // Tech-Forward & Digital
  H: Leaf, // Sustainability & Eco
  I: Gift, // Events & General Gifts
  J: GraduationCap, // College Events
  K: Contact, // Visiting Cards & Stationery
};

/** Resolve a collection's icon, falling back to a neutral gift mark. */
export function collectionIcon(code: CollectionCode): LucideIcon {
  return COLLECTION_ICONS[code] ?? Gift;
}

export interface CollectionsMenuProps {
  /** Collections rendered inside the mega-menu (defaults to all 11). */
  collections: readonly Collection[];
  /** Optional per-collection product counts, keyed by code. */
  counts?: Partial<Record<CollectionCode, number>>;
}

export function CollectionsMenu({ collections, counts }: CollectionsMenuProps) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  // Close on outside click + Escape while open (accessible dismissal).
  React.useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium",
          "text-warm-white/85 transition-colors hover:text-gold",
          open && "text-gold",
        )}
      >
        Collections
        <ChevronDown
          className={cn(
            "size-4 transition-transform duration-200",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="All collections"
          className={cn(
            "absolute right-0 top-full mt-2 w-[34rem] max-w-[calc(100vw-2rem)]",
            "rounded-xl border border-card-border bg-warm-white p-3 text-body shadow-xl",
          )}
        >
          <div className="grid grid-cols-2 gap-1">
            {collections.map((collection) => {
              const Icon = collectionIcon(collection.code);
              const count = counts?.[collection.code];
              return (
                <Link
                  key={collection.code}
                  href={`/${collection.slug}`}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={cn(
                    "group flex items-center gap-3 rounded-lg px-3 py-2.5",
                    "transition-colors hover:bg-cream",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg",
                      "bg-cream text-navy transition-colors group-hover:bg-gold group-hover:text-navy",
                    )}
                  >
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-navy">
                      {collection.name}
                    </span>
                    {typeof count === "number" && (
                      <span className="block text-xs text-body/60">
                        {count} {count === 1 ? "product" : "products"}
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default CollectionsMenu;
