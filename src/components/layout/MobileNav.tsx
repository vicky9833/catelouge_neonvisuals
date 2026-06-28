"use client";

// MobileNav - client component (FIX 1: Header & navigation).
//
// The mobile (< 1024px) navigation: a hamburger control that opens a full
// drawer/sheet listing every collection vertically (icon + name + optional
// count), plus an "All Products" link and a gold WhatsApp CTA. Selecting any
// link closes the drawer. Owns its own open/closed state and is hidden at the
// `lg` breakpoint where the desktop nav takes over.
import * as React from "react";
import Link from "next/link";
import { Menu } from "lucide-react";

import { collectionIcon } from "@/components/layout/CollectionsMenu";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { Collection, CollectionCode } from "@/lib/collections";
import { buildWhatsAppUrl } from "@/lib/utils";
import { cn } from "@/lib/utils";

export interface MobileNavProps {
  /** Collections rendered vertically in the drawer (defaults to all 11). */
  collections: readonly Collection[];
  /** Optional per-collection product counts, keyed by code. */
  counts?: Partial<Record<CollectionCode, number>>;
  /** Where "All Products" links to. */
  allProductsHref?: string;
}

export function MobileNav({
  collections,
  counts,
  allProductsHref = "/products",
}: MobileNavProps) {
  const [open, setOpen] = React.useState(false);
  const whatsAppHref = buildWhatsAppUrl("general");

  return (
    <div className="lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Open navigation menu"
            className="text-warm-white hover:bg-white/10 hover:text-gold"
          >
            <Menu className="size-5" aria-hidden="true" />
          </Button>
        </SheetTrigger>

        <SheetContent
          side="left"
          className="w-[88vw] max-w-sm border-card-border bg-warm-white p-0 text-body"
        >
          <SheetHeader className="border-b border-card-border bg-navy px-5 py-4">
            <SheetTitle className="text-base font-semibold tracking-tight text-warm-white">
              <span className="text-warm-white">NEON</span>{" "}
              <span className="text-gold">VISUALS</span>
            </SheetTitle>
          </SheetHeader>

          <nav
            aria-label="Mobile"
            className="flex h-[calc(100%-4rem)] flex-col overflow-y-auto px-3 py-4"
          >
            <Link
              href={allProductsHref}
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-3 text-sm font-semibold text-navy transition-colors hover:bg-cream"
            >
              All Products
            </Link>

            <p className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-body/50">
              Collections
            </p>

            <ul className="flex flex-col">
              {collections.map((collection) => {
                const Icon = collectionIcon(collection.code);
                const count = counts?.[collection.code];
                return (
                  <li key={collection.code}>
                    <Link
                      href={`/${collection.slug}`}
                      onClick={() => setOpen(false)}
                      className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-cream"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-cream text-navy transition-colors group-hover:bg-gold">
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
                  </li>
                );
              })}
            </ul>

            {whatsAppHref && (
              <a
                href={whatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className={cn(
                  "mt-5 block rounded-full bg-gold px-4 py-3 text-center text-sm font-semibold text-navy",
                  "transition-colors hover:bg-[#b08f47]",
                )}
              >
                WhatsApp Us
              </a>
            )}
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default MobileNav;
