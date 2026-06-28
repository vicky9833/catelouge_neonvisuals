# Design Document

## Overview

This document describes the technical design for the **Neon Visuals premium digital product catalog** — a standalone website deployed at `catalog.neonvisuals.in`. The catalog publicly displays prices for 120+ personalised corporate gifts across 11 collections (A–K), surfaces bulk pricing tiers, and routes all purchase intent to WhatsApp. There is no cart, checkout, or payment.

The requirements this design satisfies are defined in #[[file:requirements.md]].

### Goals

- Serve fast, SEO-rich public catalog pages (homepage, 11 collection pages, 120+ product pages) using Server Components + ISR with a 300s revalidation interval (Req 11).
- Display single-unit and bulk prices in Indian number format and route enquiries to WhatsApp with context-specific, correctly URL-encoded messages (Req 1, 2, 3, 5).
- Provide an authenticated admin panel for product/price management, CSV bulk price updates, and image management (Req 6, 7, 8, 9).
- Enforce data integrity and public-read-only access through PostgreSQL constraints and Supabase RLS (Req 4).
- Apply consistent premium branding and responsive layout (Req 12, 13).

### Technology Stack (pre-selected)

| Concern | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, React Server Components, TypeScript, `src/` directory) |
| Styling | Tailwind CSS v4 + shadcn/ui |
| Backend / DB | Supabase (PostgreSQL, Auth, Storage) |
| Hosting | Vercel |
| Body font | Plus Jakarta Sans |
| Numeric/price font | Space Grotesk |
| Rendering | ISR, `revalidate = 300` |

### Key Design Decisions (resolving open questions)

**Open question (a) — Admin authentication approach.** Two candidates were considered:

- **Supabase Auth** (managed email/password, JWT sessions, built-in lockout-ish flows).
- **Custom `catalog_admins` table with bcrypt + self-managed session.**

**Decision: use a custom credential store (`catalog_admins` with bcrypt) combined with a Next.js–managed httpOnly session cookie and middleware route protection.** Rationale: the requirements (Req 6.1–6.9) explicitly mandate a `catalog_admins` table holding bcrypt-hashed passwords, a generic error that does not reveal which field was wrong, per-email lockout after 5 failures in 15 minutes, and a 30-minute inactivity timeout. These are prescriptive behaviors that are simpler to implement deterministically against our own table than to bend Supabase Auth's hosted flows around. The single-admin (founder) scale makes the operational burden of self-managed auth negligible. We still rely on Supabase for everything else (data, storage). The session is a signed, httpOnly, `Secure`, `SameSite=Lax` cookie carrying an opaque server-verifiable token; verification and timeout enforcement happen in middleware and server actions using the **service-role** client (never exposed to the browser).

> Security note: All admin write paths and the `catalog_admins` table are reachable only via the server-side service-role client. The anon (public) client can never read admin records or perform product writes — enforced by RLS (Req 4.10, 7.9, 6.x).

**Open question (b) — Price precision.** Single-unit prices are whole-rupee in practice but the data model stores `NUMERIC(12,2)`. **Decision: store all monetary fields as `NUMERIC(12,2)` (two decimal places) for exactness and to satisfy the 0.00–999,999,999.99 range constraint (Req 4.2), but format for display with Indian digit grouping.** Display rule: the bestsellers section formats with two decimal places (Req 1.7), while other surfaces use the same `Intl.NumberFormat('en-IN')` helper configured to show two fraction digits consistently so prices like `₹1,49,999.00` render predictably. Because money is stored as exact decimal (not floating point) and validated against fixed bounds, rounding ambiguity is avoided. The formatting helper is a single pure function reused everywhere (testable as a property).

## Architecture

The system is a single Next.js 15 application on Vercel. Public pages are statically generated and refreshed via ISR; admin pages and API routes run as dynamic server code. Supabase provides the PostgreSQL database, Storage bucket, and is accessed through two server clients (anon for public reads, service-role for admin writes).

```mermaid
graph TD
    subgraph Client
        PV[Public Visitor Browser]
        AD[Admin Browser]
    end

    subgraph Vercel[Vercel - Next.js 15 App Router]
        MW[Edge Middleware<br/>admin route protection]
        subgraph Public[Public Pages - Server Components + ISR 300s]
            HP[Homepage /]
            CP[Collection /collection/<br/>collection]
            PP[Product /product/slug]
            SEO[sitemap.ts / robots.ts]
        end
        subgraph AdminUI[Admin Pages - dynamic]
            LOGIN[/admin login]
            DASH[/admin/dashboard]
        end
        subgraph API[Route Handlers]
            APIP[/api/products]
            APIPID[/api/products/id]
            APIAUTH[/api/auth]
            APIUP[/api/upload]
        end
    end

    subgraph Supabase
        DB[(PostgreSQL<br/>products, catalog_admins)]
        AUTHZ[RLS Policies]
        ST[Storage bucket<br/>catalog-images]
    end

    PV -->|HTTPS| Public
    AD -->|HTTPS| MW
    MW --> AdminUI
    MW --> API
    Public -->|anon client read is_active=true| DB
    AdminUI -->|service-role| DB
    API -->|service-role| DB
    API -->|service-role| ST
    PV -->|public read URL| ST
    DB --- AUTHZ
    Public -.->|wa.me deep link| WA[WhatsApp]
    AD -.->|verify session cookie| MW
```

### Rendering and data-access strategy

- **Public pages** are React Server Components exported with `export const revalidate = 300`. They read product/collection data through the **anon Supabase client**, which RLS restricts to `is_active = true` rows (Req 4.9, 11.3). Static params for collection and product pages are produced via `generateStaticParams`. ISR serves the last good cached page during regeneration and on regeneration failure (Req 11.5, 11.6).
- **Admin pages** are dynamic (`export const dynamic = 'force-dynamic'`), protected by middleware, and read/write through the **service-role client** in server actions / route handlers (Req 7, 8, 9).
- **Route handlers** (`/api/*`) handle auth, uploads, and product mutations that need request/response semantics (file streams, CSV, login). All mutating handlers re-verify the admin session server-side (defense in depth beyond middleware).
- **Middleware** matches `/admin/:path*` and the mutating `/api/*` routes, verifies the session cookie, enforces the 30-minute inactivity timeout, and redirects unauthenticated users to login preserving the originally requested path (Req 6.5, 6.9).

## Folder Structure

```
src/
  app/
    layout.tsx                      # Root layout: fonts, Header/Footer, brand theme
    page.tsx                        # Homepage (ISR)
    [collection]/
      page.tsx                      # Collection page (ISR, generateStaticParams)
    product/
      [slug]/
        page.tsx                    # Product detail page (ISR, generateStaticParams)
    admin/
      page.tsx                      # Admin login (dynamic)
      dashboard/
        page.tsx                    # Admin dashboard (dynamic, protected)
    api/
      products/route.ts             # GET list / POST create (service-role)
      products/[id]/route.ts        # GET / PATCH / DELETE single product
      auth/route.ts                 # POST login / DELETE logout
      upload/route.ts               # POST image upload / DELETE image
    sitemap.ts                      # Sitemap (excludes /admin)
    robots.ts                       # robots.txt (disallow /admin)
    not-found.tsx                   # Global 404
  components/
    layout/
      Header.tsx                    # Fixed navy header, logo, nav, WA CTA (client for scroll/menu)
      Footer.tsx                    # Contact details, collections list, brand
      MobileNav.tsx                 # Hamburger menu (client)
    catalog/
      ProductCard.tsx               # Card: image, name, PriceTag, badges
      ProductGrid.tsx               # Responsive 1/2/3-4 column grid
      ProductGallery.tsx            # Client: image gallery with thumbnails
      ProductDetail.tsx             # Detail layout composition
      PriceTag.tsx                  # Indian-formatted price (Space Grotesk)
      CollectionCard.tsx            # Collection grid tile w/ "Starting from"
      CollectionHero.tsx            # Collection page hero
      EnquiryButton.tsx             # Client: builds wa.me link, opens new tab
      BulkPricingNote.tsx           # Renders defined bulk tiers
      PersonalisationInfo.tsx       # Personalisation types + pricing
      FilterBar.tsx                 # Client: search + sort + tag filters
      CategoryNav.tsx               # Collection navigation
    admin/
      AdminLogin.tsx                # Client: login form, error/lockout display
      PriceEditor.tsx               # Client: inline/drawer price editing
      ProductManager.tsx            # Client: product list, flag toggles
      ImageUploader.tsx             # Client: upload, 5-image limit, primary designation
    ui/                             # shadcn/ui primitives (button, input, dialog, ...)
  lib/
    supabase/
      client.ts                     # Browser anon client (rarely used)
      server.ts                     # Server anon client (public reads, RLS-bound)
      admin.ts                      # Service-role client (server-only)
    utils.ts                        # cn(), formatINR(), buildWhatsAppUrl(), csv helpers
    products.ts                     # Product type + product data-access functions
    collections.ts                  # Collection type + COLLECTIONS constant (A-K)
  data/
    collections.ts                  # Static collection metadata (code, name, order)
    products-seed.ts                # Seed data for initial DB population
  middleware.ts                     # Admin route protection + session/inactivity checks
```

## Components and Interfaces

### TypeScript domain types (`src/lib`)

```typescript
// src/lib/collections.ts
export type CollectionCode =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K';

export interface Collection {
  code: CollectionCode;
  name: string;          // e.g. "Welcome & Onboarding"
  slug: string;          // route segment, e.g. "welcome-onboarding"
  sortOrder: number;
}

export type PersonalisationType =
  | 'laser_engrave' | 'embroidery' | 'print' | 'deboss';

// src/lib/products.ts
export interface Product {
  id: string;                         // UUID
  sku: string;                        // unique
  name: string;
  slug: string;                       // unique
  tagline: string | null;
  description: string | null;
  collectionCode: CollectionCode;
  collectionName: string;
  price: number;                      // single-unit, NUMERIC(12,2)
  priceBulk25: number | null;
  priceBulk100: number | null;
  personalisationBasePrice: number | null;
  personalisationPremiumPrice: number | null;
  materials: string | null;
  dimensions: string | null;
  weight: string | null;
  leadTime: number | null;            // business days 0-365
  moq: number;                        // >= 1
  personalisationTypes: PersonalisationType[];
  personalisationDescription: string | null;
  imageUrl: string | null;            // primary image
  galleryImages: string[];
  wowFactor: number;                  // 1-10
  deskTest: boolean;
  isNew: boolean;
  isBestseller: boolean;
  isActive: boolean;
  tags: string[];
  sortOrder: number;                  // >= 0
  metaTitle: string | null;
  metaDescription: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SortOption =
  | 'price-asc' | 'price-desc' | 'bestsellers' | 'newest';
```

### Public components

| Component | Type | Responsibility | Key props |
| --- | --- | --- | --- |
| `Header` | Client | Fixed navy header (Req 12.4, 12.5, 13.2, 13.8); logo, nav links, WhatsApp CTA; toggles `MobileNav` below 768px | `collections: Collection[]` |
| `MobileNav` | Client | Hamburger menu expand/collapse (Req 12.6, 12.7) | `collections`, `open`, `onClose` |
| `Footer` | Server | Contact details, collections list, brand name (Req 12.8) | `collections` |
| `ProductGrid` | Server | Responsive grid 1 / 2 / 3–4 columns (Req 12.1–12.3) | `products: Product[]` |
| `ProductCard` | Server | Image (or placeholder), name, `PriceTag`, new/bestseller badges; links to detail | `product` |
| `PriceTag` | Server | Renders `formatINR(price)` in Space Grotesk gold (Req 13.3, 13.6) | `value`, `fractionDigits?` |
| `CollectionCard` | Server | Collection tile: code, name, product count, "Starting from {lowest}" (Req 1.4) | `collection`, `productCount`, `lowestPrice` |
| `CollectionHero` | Server | Collection page hero/title | `collection` |
| `ProductGallery` | Client | Primary + gallery image carousel/thumbnails; placeholder fallback (Req 3.2, 3.3, 9.10) | `images`, `productName` |
| `ProductDetail` | Server | Composes gallery, pricing, personalisation, specs (omitting undefined fields per Req 3.5), related products | `product`, `related` |
| `BulkPricingNote` | Server | Shows defined bulk tiers only (Req 3.6, 3.7) | `priceBulk25`, `priceBulk100` |
| `PersonalisationInfo` | Server | Personalisation types + base/premium pricing (Req 3.8) | `types`, `basePrice`, `premiumPrice`, `description` |
| `EnquiryButton` | Client | Builds `wa.me` link via `buildWhatsAppUrl`, opens new tab; omitted when required fields missing (Req 5.1–5.6) | `variant: 'product'\|'collection'\|'general'`, `product?`, `collectionName?` |
| `FilterBar` | Client | Search (trim, 1–100 chars), sort select, tag filters; empty-state retains selections (Req 2.3–2.8) | `tags`, `value`, `onChange` |
| `CategoryNav` | Server | Links to all 11 collections | `collections` |

### Admin components

| Component | Type | Responsibility | Key props |
| --- | --- | --- | --- |
| `AdminLogin` | Client | Email/password form; preserves email on failure; shows generic error + lockout message (Req 6.4, 6.7, 6.8) | — |
| `ProductManager` | Client | Lists all products incl. inactive (visual indicator); flag toggles for is_active/is_bestseller/is_new (Req 7.1, 7.4–7.6) | `products` |
| `PriceEditor` | Client | Inline/drawer price editing with client+server validation (Req 7.2, 7.3, 7.8); CSV export/import + change preview (Req 8) | `product` |
| `ImageUploader` | Client | Upload (type/size validation, 5-image limit), primary designation, delete (Req 9.2–9.9) | `sku`, `images` |

### API route handlers

| Route | Methods | Purpose | Auth |
| --- | --- | --- | --- |
| `/api/auth` | `POST` (login), `DELETE` (logout) | Verify bcrypt credentials, set/clear httpOnly session cookie, enforce lockout (Req 6) | public POST (rate/lockout limited) |
| `/api/products` | `GET`, `POST` | List all products (admin) / create product with uniqueness + range validation (Req 4, 7) | admin |
| `/api/products/[id]` | `GET`, `PATCH`, `DELETE` | Read / update (price + field validation) / delete a product (Req 7) | admin |
| `/api/products` (csv) | `POST` (multipart `mode=csv-preview`/`csv-apply`), `GET` (`?export=csv`) | CSV export, validate, preview, apply (Req 8) | admin |
| `/api/upload` | `POST`, `DELETE` | Upload image to `{SKU}/`, delete image, re-designate primary (Req 9) | admin |

### Data-access functions (`src/lib/products.ts`, server-only)

```typescript
getActiveProductsByCollection(code: CollectionCode): Promise<Product[]>   // sorted: sortOrder asc, sku asc
getActiveProductBySlug(slug: string): Promise<Product | null>
getBestsellers(limit?: number): Promise<Product[]>                        // is_bestseller && is_active
getRelatedProducts(p: Product, limit = 4): Promise<Product[]>             // same collection, excludes self
getCollectionSummaries(): Promise<CollectionSummary[]>                    // count + lowest active price
getAllProductsForAdmin(): Promise<Product[]>                             // includes inactive (service-role)
```

## Data Models

### `products` table

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE products (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku                         TEXT NOT NULL UNIQUE,
  name                        TEXT NOT NULL,
  slug                        TEXT NOT NULL UNIQUE,
  tagline                     TEXT,
  description                 TEXT,
  collection_code             CHAR(1) NOT NULL,
  collection_name             TEXT NOT NULL,
  price                       NUMERIC(12,2) NOT NULL DEFAULT 0,
  price_bulk_25               NUMERIC(12,2),
  price_bulk_100              NUMERIC(12,2),
  personalisation_base_price  NUMERIC(12,2),
  personalisation_premium_price NUMERIC(12,2),
  materials                   TEXT,
  dimensions                  TEXT,
  weight                      TEXT,
  lead_time                   INTEGER,
  moq                         INTEGER NOT NULL DEFAULT 1,
  personalisation_types       TEXT[] NOT NULL DEFAULT '{}',
  personalisation_description TEXT,
  image_url                   TEXT,
  gallery_images              TEXT[] NOT NULL DEFAULT '{}',
  wow_factor                  INTEGER NOT NULL DEFAULT 5,
  desk_test                   BOOLEAN NOT NULL DEFAULT TRUE,
  is_new                      BOOLEAN NOT NULL DEFAULT FALSE,
  is_bestseller               BOOLEAN NOT NULL DEFAULT FALSE,
  is_active                   BOOLEAN NOT NULL DEFAULT TRUE,
  tags                        TEXT[] NOT NULL DEFAULT '{}',
  sort_order                  INTEGER NOT NULL DEFAULT 0,
  meta_title                  TEXT,
  meta_description            TEXT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Req 4.2 value ranges
  CONSTRAINT chk_price            CHECK (price BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_price_bulk_25    CHECK (price_bulk_25 IS NULL OR price_bulk_25 BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_price_bulk_100   CHECK (price_bulk_100 IS NULL OR price_bulk_100 BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_pers_base        CHECK (personalisation_base_price IS NULL OR personalisation_base_price BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_pers_premium     CHECK (personalisation_premium_price IS NULL OR personalisation_premium_price BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_moq              CHECK (moq >= 1),
  CONSTRAINT chk_wow_factor       CHECK (wow_factor BETWEEN 1 AND 10),
  CONSTRAINT chk_lead_time        CHECK (lead_time IS NULL OR lead_time BETWEEN 0 AND 365),
  CONSTRAINT chk_sort_order       CHECK (sort_order >= 0),
  -- Req 4.5/4.6 collection code set
  CONSTRAINT chk_collection_code  CHECK (collection_code IN ('A','B','C','D','E','F','G','H','I','J','K')),
  -- Req 4.7/4.8 personalisation types set (every element must be in the allowed set)
  CONSTRAINT chk_pers_types       CHECK (personalisation_types <@ ARRAY['laser_engrave','embroidery','print','deboss']::TEXT[])
);

-- Indexes for common access paths
CREATE INDEX idx_products_collection_active ON products (collection_code, is_active);
CREATE INDEX idx_products_sort ON products (collection_code, sort_order, sku);
CREATE INDEX idx_products_bestseller ON products (is_bestseller) WHERE is_active;
CREATE INDEX idx_products_slug ON products (slug);
CREATE INDEX idx_products_tags ON products USING GIN (tags);

-- updated_at trigger (Req 4.x freshness)
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

> Note: SKU uniqueness (Req 4.3) and slug uniqueness (Req 4.4) are enforced by `UNIQUE` constraints; insert/update attempts that violate them fail atomically, leaving existing rows unchanged. Defaults (Req 4.12) are expressed as column `DEFAULT`s: `price 0`, `moq 1`, `wow_factor 5`, `desk_test true`, `is_active true`.

### Row-Level Security

```sql
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- Req 4.9: public (anon) read only active products
CREATE POLICY products_public_read ON products
  FOR SELECT TO anon
  USING (is_active = TRUE);

-- Req 4.10 / 7.9: anon cannot write (no INSERT/UPDATE/DELETE policies for anon = denied)

-- Service role bypasses RLS for all admin operations (full access).
-- (No policy needed; the service_role key bypasses RLS by design.)
```

### `catalog_admins` table

```sql
CREATE TABLE catalog_admins (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,           -- bcrypt hash only (Req 6.2)
  name          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE catalog_admins ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies: only the service-role client (server-side) may read.
-- This prevents any public exposure of admin emails or hashes (Req 6.2, 6.x).
```

A small in-memory / table-backed structure tracks failed-login attempts per email for lockout (Req 6.8). Because the catalog runs serverless on Vercel, lockout state is persisted in a lightweight table (`admin_login_attempts(email, attempt_count, window_start, locked_until)`) accessed via the service-role client so it survives across function invocations.

```sql
CREATE TABLE admin_login_attempts (
  email         TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  window_start  TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until  TIMESTAMPTZ
);
ALTER TABLE admin_login_attempts ENABLE ROW LEVEL SECURITY; -- service-role only
```

### Supabase Storage

- Public bucket **`catalog-images`** with publicly readable URLs (Req 9.11).
- Objects stored under `{SKU}/` prefixes (Req 9.1, 9.2), e.g. `catalog-images/NV-A-001/main.jpg`.
- Max 5 objects per `{SKU}/` prefix (enforced in the upload handler, Req 9.3, 9.4).
- Upload validation: supported image MIME types (`image/jpeg`, `image/png`, `image/webp`, `image/avif`) and size ≤ 5 MB (Req 9.5), validated before any byte is written; failed/partial uploads write nothing (Req 9.9).
- Primary image = first stored object; remaining objects are gallery images (Req 9.6). Deleting the primary promotes the next remaining object (Req 9.8). The `products.image_url` and `products.gallery_images` columns mirror this ordering and are updated transactionally with storage operations.

### Static collection metadata (`src/data/collections.ts`)

The 11 collections (Req 2.1) are static reference data, keyed by code A–K with display name and slug. Collection membership of a product is derived from `collection_code`. This avoids a separate collections table while keeping names consistent.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The following properties were derived from the acceptance criteria in #[[file:requirements.md]] via the prework analysis. Each targets a pure function or deterministic transformation in `src/lib` (formatting, URL building, validation, filtering, sorting, structured-data generation, image-list logic), which keeps them cheap to run at 100+ iterations. Infrastructure-bound criteria (RLS, ISR, Storage I/O, performance, responsive CSS, branding) are validated by integration/snapshot/example tests instead (see Testing Strategy).

### Property 1: Indian number formatting

*For any* non-negative monetary amount within the allowed range, `formatINR` produces a string prefixed with "₹" using Indian digit grouping (lakh/crore: the rightmost three digits grouped, then groups of two) and exactly two fraction digits.

**Validates: Requirements 1.4, 1.7, 2.10, 3.4**

### Property 2: Bestseller selection is clamped and correct

*For any* set of products, the bestsellers selection returns at most 6 products, all of which have `is_bestseller` true and `is_active` true, and the returned count equals `min(6, number_of_active_bestsellers)`.

**Validates: Requirements 1.2, 1.3**

### Property 3: Collection summary lowest price and count

*For any* set of products in a collection, the computed collection summary's product count equals the number of active products in that collection, and its "starting from" price equals the minimum single-unit price among those active products (or is absent when there are none).

**Validates: Requirements 1.4**

### Property 4: Collection page shows only active members

*For any* set of products and any collection code, the products displayed on that collection page are exactly those whose `collection_code` matches and whose `is_active` is true.

**Validates: Requirements 2.2**

### Property 5: Search filtering trims and matches case-insensitively

*For any* set of active products and any search term of 1–100 characters, after trimming leading/trailing whitespace the result contains exactly those products whose name, tagline, or any tag contains the trimmed term as a case-insensitive substring.

**Validates: Requirements 2.3**

### Property 6: Sort options reorder correctly

*For any* list of products and any sort option, the sorted output is a permutation of the input (no products added or lost) that satisfies the option's ordering predicate: ascending single-unit price for "Price Low→High", descending for "Price High→Low", `is_bestseller`-true products first for "Bestsellers", and `is_new`-true products first for "Newest".

**Validates: Requirements 2.4, 2.5**

### Property 7: Tag filtering matches at least one selected tag

*For any* set of active products and any non-empty set of selected tags, the result contains exactly those active products sharing at least one tag with the selection.

**Validates: Requirements 2.6**

### Property 8: Image gallery composition

*For any* product with an optional primary image and a list of gallery images, the rendered gallery equals the primary image (when present) followed by all gallery images in order; when only a primary image exists the gallery contains only the primary image; the first stored image is always treated as primary.

**Validates: Requirements 3.2, 3.3, 9.6**

### Property 9: Product detail field projection

*For any* product, the set of detail fields rendered (tagline, description, materials, dimensions, weight, lead time, MOQ, personalisation info) equals exactly the set of those fields that are defined (non-null); undefined fields are omitted and no defined field is dropped.

**Validates: Requirements 3.4, 3.5, 3.8**

### Property 10: Bulk pricing display reflects defined tiers

*For any* product, the bulk pricing section displays exactly the bulk tiers that are defined: it shows a tier for each of `price_bulk_25` and `price_bulk_100` that is non-null and is absent entirely when both are null.

**Validates: Requirements 3.6, 3.7**

### Property 11: Related products selection

*For any* product and its collection, the related-products result contains at most 4 products, never includes the product itself, and includes only active products from the same collection; it is empty when the collection has no other active products.

**Validates: Requirements 3.9, 3.10**

### Property 12: WhatsApp enquiry message construction

*For any* product (with name, SKU, collection name, and single-unit price) and for any collection name, the constructed `wa.me/919019409590?text=...` link, when URL-decoded, yields exactly the specified message template with the supplied values substituted (the product template for product enquiries; a message containing the collection name for collection enquiries).

**Validates: Requirements 3.11, 5.1, 5.2, 2.9**

### Property 13: URL encoding of reserved characters round-trips

*For any* dynamic text (including reserved characters space, `&`, `?`, `=`, `#`, `+`, and newline), the encoded query value placed in the enquiry link contains no raw reserved characters and decoding it reproduces the original text exactly.

**Validates: Requirements 5.4**

### Property 14: Enquiry availability guard

*For any* product, the product enquiry action is offered if and only if the product has all of name, SKU, collection name, and single-unit price defined; when any is missing no enquiry link is produced.

**Validates: Requirements 5.6**

### Property 15: Product field constraint validation

*For any* candidate product record, validation accepts it if and only if all of the following hold: every monetary field is within 0.00–999,999,999.99, MOQ ≥ 1, wow_factor in 1–10, lead time (when present) in 0–365, sort order ≥ 0, collection code in {A–K}, and every personalisation type in {laser_engrave, embroidery, print, deboss}.

**Validates: Requirements 4.2, 4.5, 4.6, 4.7, 4.8**

### Property 16: Default display ordering

*For any* set of products in a collection, the display ordering is non-decreasing by `sort_order`, with ties broken by ascending SKU, and the output is a permutation of the input.

**Validates: Requirements 4.11**

### Property 17: Admin/CSV price-value validation

*For any* numeric or string price value, the price validator accepts it if and only if it parses to a number within 0.01–999,999.99 (admin edits and CSV price/bulk values); non-numeric, negative, zero, and over-maximum values are rejected.

**Validates: Requirements 7.3, 7.8, 8.5, 8.6**

### Property 18: CSV export round-trip

*For any* set of products, exporting to CSV and parsing the result back reproduces each product's `sku`, `price`, `price_bulk_25`, and `price_bulk_100` values (with undefined bulk values represented as empty cells), and the header row is exactly `sku,price,price_bulk_25,price_bulk_100`.

**Validates: Requirements 8.1**

### Property 19: CSV import validation, exclusion, and preview accounting

*For any* uploaded CSV with the correct header and any set of data rows, the import pipeline excludes exactly the rows whose `sku` is not a case-sensitive match to an existing product or whose price/bulk values fail price validation (each reported with its row number), includes all other rows in the preview with their current and proposed values, the count of preview rows plus excluded rows equals the total data rows, and no product price is mutated until the preview is confirmed.

**Validates: Requirements 8.2, 8.4, 8.5, 8.6, 8.7, 8.9**

### Property 20: Password hashing verification round-trip

*For any* password string, verifying that password against its own bcrypt hash succeeds, and verifying any different password against that hash fails.

**Validates: Requirements 6.3**

### Property 21: Image upload limit enforcement

*For any* current count of stored images for a SKU, an additional upload is accepted if and only if the current count is less than 5; when the count is already 5 the upload is rejected and the existing image set is left unchanged.

**Validates: Requirements 9.3, 9.4**

### Property 22: Image file type and size validation

*For any* (MIME type, byte size) pair, an upload is accepted if and only if the MIME type is a supported image type and the size is at most 5 MB; rejected files contribute nothing to storage.

**Validates: Requirements 9.5**

### Property 23: Primary image promotion on deletion

*For any* non-empty ordered list of a product's images, deleting the primary (first) image while at least one image remains makes the previous second image the new primary, and preserves the relative order of the remaining images.

**Validates: Requirements 9.8**

### Property 24: Page title templating

*For any* page name, the generated `<title>` equals exactly "{Page} | Neon Visuals Catalog — Premium Corporate Gifting" with {Page} substituted.

**Validates: Requirements 10.1**

### Property 25: Product JSON-LD Offer schema

*For any* product, the generated JSON-LD is a valid Offer schema in which `priceCurrency` equals "INR" when a price is defined and the `price` field is present and numeric; when no price is defined the `price` field is omitted entirely (never empty or zero).

**Validates: Requirements 10.2, 10.3**

### Property 26: Collection JSON-LD ItemList schema

*For any* collection, the generated JSON-LD is a valid ItemList whose items are exactly the collection's active products in display order; the list is empty when the collection has no active products.

**Validates: Requirements 10.4, 10.5**

### Property 27: Sitemap contents and admin exclusion

*For any* set of products, the generated sitemap URL set equals the homepage plus every collection page plus every active product detail page, and contains no `/admin` route.

**Validates: Requirements 10.6**

### Property 28: Exactly one Open Graph image per public page

*For any* public page, the generated metadata exposes exactly one Open Graph image: the product's hero image when available, otherwise the default Open Graph image.

**Validates: Requirements 10.9**

## Error Handling

| Scenario | Handling | Requirements |
| --- | --- | --- |
| Product not active or nonexistent | Public data-access returns `null`; page calls `notFound()` → renders `not-found.tsx` with an "unavailable" message | 3.12 |
| Public attempts write / read of inactive row | RLS denies (no anon write policies; SELECT limited to `is_active`); server treats denial as empty/forbidden, never leaks data | 4.9, 4.10, 7.9 |
| Duplicate SKU / slug on create or update | DB `UNIQUE` violation caught; the entire operation is rejected atomically, existing record unchanged, validation error surfaced ("SKU/slug already in use") | 4.3, 4.4, 7.7 |
| Out-of-range field / price value | Rejected by validator (client + server) and DB CHECK constraints; existing values retained; specific error message returned | 4.2, 7.8 |
| Invalid login credentials | Generic error "email or password is incorrect" (no field disclosure); submitted email retained; failed attempt counted toward lockout | 6.4, 6.8 |
| Empty email/password on login | Field-level validation error before any DB call | 6.7 |
| Account locked (5 failures / 15 min) | Further attempts for that email rejected for 15 minutes with a "temporarily locked" message | 6.8 |
| Session inactive 30 min | Middleware invalidates session cookie and redirects to login on next admin request | 6.9 |
| CSV wrong/missing header | Entire file rejected, header error reported, no changes applied | 8.3 |
| CSV invalid row (unknown SKU / bad price) | Row excluded with its row number reported; valid rows still previewed/applied | 8.4, 8.5, 8.6 |
| Image limit exceeded (>5) | Additional upload rejected, existing 5 retained, "5-image limit reached" error | 9.4 |
| Invalid image type/size | File rejected before storage write; "invalid file type or size" error; nothing stored | 9.5 |
| Storage failure mid-upload | No partial object persisted; DB image columns unchanged; "upload did not complete" error | 9.9 |
| Missing product images | Placeholder image (navy bg, gold "NV" monogram, product name) rendered | 9.10 |
| ISR revalidation failure | Last successfully generated page continues to serve; no error to visitor; prior cache retained | 11.6 |
| WhatsApp link fails to open | Page state preserved (link target `_blank`; no client navigation away) | 1.8 |
| Missing enquiry-required fields | Enquiry action omitted entirely; WhatsApp not opened | 5.6 |

## Testing Strategy

### Dual approach

- **Property-based tests** validate the 28 universal properties above against the pure functions in `src/lib` (formatting, URL building, validation, filtering/sorting, gallery/image logic, structured-data generation, CSV pipeline, bcrypt verification).
- **Unit tests** cover concrete examples, defaults, and edge cases (e.g., default sort = Newest 2.5, duplicate SKU/slug 4.3/4.4, default values 4.12, empty-field login 6.7, lockout counting 6.8, inactivity timeout 6.9, CSV header rejection 8.3, placeholder rendering 9.10, not-found 3.12).
- **Integration tests** cover infrastructure and external behavior not suited to PBT: RLS enforcement (4.9, 4.10, 7.9), CSV apply + throughput (8.8), Storage upload/delete/path conventions (9.1, 9.2, 9.7, 9.9, 9.11), ISR revalidation and resilience (11.4, 11.5, 11.6), and the auth flow end-to-end (6.1, 6.5, 6.6).
- **Snapshot / component tests** cover rendering and responsive layout (12.1–12.8), branding colors/fonts/logo and font fallback (13.1–13.8), section composition (1.1), and Open Graph/title output.
- **Performance tests** (load testing, e.g. k6/Lighthouse) cover latency criteria (1.1 3s, 1.5 2s, 11.2 2s p95 @ 100 concurrent, 7.1 3s).

### Property-based testing setup

- **Library**: `fast-check` integrated with the project test runner (Vitest). Do not hand-roll property testing.
- **Iterations**: each property test runs a minimum of **100 iterations**.
- **Single test per property**: each of the 28 correctness properties is implemented by exactly one property-based test.
- **Tagging**: each property test is tagged with a comment in the format:
  `// Feature: neon-visuals-catalog, Property {number}: {property_text}`
- **Generators**: custom `fast-check` arbitraries for `Product` (valid and intentionally invalid variants), collection codes, personalisation-type arrays, search terms (including whitespace-padded and mixed-case), tag sets, monetary values (in/out of range), image lists, and CSV rows (valid/invalid). The product generator covers edge cases called out in the prework: empty/whitespace search terms, non-ASCII and reserved characters in names (for URL encoding), null subsets of optional fields, and boundary monetary values (0.00, 0.01, 999,999.99, 999,999,999.99).

### Test data and isolation

- Pure-function properties run fully in-memory with no Supabase dependency.
- Integration tests run against a local Supabase instance (or a dedicated test project) with seed data from `src/data/products-seed.ts`, and are reset between runs.
- The service-role key is provided only to server-side test setup, never bundled into client test code.

## Requirements Traceability Summary

| Requirement | Primary design coverage |
| --- | --- |
| 1 Homepage | Server Component homepage + ISR; bestseller selection (Prop 2), collection summaries (Prop 3), INR format (Prop 1); general enquiry (Prop 12) |
| 2 Collection pages | `[collection]/page.tsx` + `FilterBar`; filters/sort/search (Props 4, 5, 6, 7); INR (Prop 1); collection enquiry (Prop 12) |
| 3 Product detail | `product/[slug]/page.tsx` + `ProductDetail`/`ProductGallery`; gallery (Prop 8), projection (Prop 9), bulk (Prop 10), related (Prop 11), product enquiry (Prop 12); not-found handling |
| 4 Data model | `products` schema, CHECK constraints, RLS, defaults, ordering (Props 15, 16); uniqueness via UNIQUE |
| 5 WhatsApp enquiry | `buildWhatsAppUrl` + `EnquiryButton` (Props 12, 13, 14); no cart/checkout |
| 6 Admin auth | Custom `catalog_admins` + bcrypt + httpOnly session + middleware; lockout/inactivity tables; bcrypt verify (Prop 20) |
| 7 Product management | `ProductManager`/`PriceEditor`, `/api/products*`; price validation (Prop 17); RLS for non-admin |
| 8 CSV bulk price | CSV export/import in `PriceEditor` + `/api/products` csv mode; round-trip (Prop 18), validation/preview (Prop 19) |
| 9 Image handling | `ImageUploader` + `/api/upload` + Storage `catalog-images/{SKU}/`; limit (Prop 21), file validation (Prop 22), promotion (Prop 23), placeholder fallback |
| 10 SEO | `metadata` API, JSON-LD (Props 25, 26), `sitemap.ts` (Prop 27), `robots.ts`, title (Prop 24), OG (Prop 28) |
| 11 Performance | Next.js Image, ISR `revalidate=300`, stale-while-revalidate behavior; load tests |
| 12 Responsive/nav | `Header`/`MobileNav`/`Footer`/`ProductGrid`; Tailwind breakpoints; snapshot tests |
| 13 Branding | Tailwind theme tokens, Plus Jakarta Sans/Space Grotesk with system fallback, logo in header |
