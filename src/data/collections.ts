// Static collection metadata (Req 2.1).
// The 11 collections (A–K) are static reference data keyed by single-letter
// code with a display name, route slug, and display sort order. Collection
// membership of a product is derived from `collection_code`, which avoids a
// separate collections table while keeping names consistent.
//
// This module holds the raw data only. Domain types and helper lookups live in
// `src/lib/collections.ts`. The type-only import below is erased at compile
// time, so there is no runtime circular dependency between the two modules.
import type { Collection } from "@/lib/collections";

export const COLLECTIONS: readonly Collection[] = [
  { code: "A", name: "Welcome & Onboarding", slug: "welcome-onboarding", sortOrder: 1 },
  { code: "B", name: "Milestone & Work Anniversary", slug: "milestone-anniversary", sortOrder: 2 },
  { code: "C", name: "CEO & Leadership Recognition", slug: "ceo-leadership", sortOrder: 3 },
  { code: "D", name: "Festive & Seasonal", slug: "festive-seasonal", sortOrder: 4 },
  { code: "E", name: "Client Appreciation", slug: "client-appreciation", sortOrder: 5 },
  { code: "F", name: "Experience Kits", slug: "experience-kits", sortOrder: 6 },
  { code: "G", name: "Tech-Forward & Digital", slug: "tech-forward", sortOrder: 7 },
  { code: "H", name: "Sustainability & Eco", slug: "sustainability-eco", sortOrder: 8 },
  { code: "I", name: "Events & General Gifts", slug: "events-general", sortOrder: 9 },
  { code: "J", name: "College Events", slug: "college-events", sortOrder: 10 },
  { code: "K", name: "Visiting Cards & Stationery", slug: "visiting-cards", sortOrder: 11 },
] as const;
