# Implementation Plan: Neon Visuals Catalog

## Overview

This plan converts the design in #[[file:design.md]] and the requirements in #[[file:requirements.md]] into an incremental, test-driven build for a Next.js 15 (App Router, TypeScript, `src/`) catalog backed by Supabase, styled with Tailwind v4 + shadcn/ui.

The build order is deliberately bottom-up so each step builds on a verified foundation: scaffold → database (schema/RLS/storage) → domain types → pure `src/lib` functions with their property-based tests → data-access layer → public UI components → public pages (ISR) → SEO → admin auth → admin product management → CSV bulk pricing → image management → seed + image-ingestion utilities → branding/responsive polish → final wiring and build verification.

Property-based tests use `fast-check` + Vitest, run a minimum of 100 iterations, and each of the design's 28 correctness properties is implemented by exactly one property test tagged:
`// Feature: neon-visuals-catalog, Property {number}: {property_text}`

Sub-tasks marked with `*` are optional (tests) and can be skipped for a faster MVP; core implementation sub-tasks are never optional.

## Tasks

- [x] 1. Scaffold project, dependencies, and tooling
  - Initialize Next.js 15 app (App Router, TypeScript, `src/` directory) per the Folder Structure in design.md
  - Add and configure Tailwind CSS v4 and initialize shadcn/ui (button, input, dialog, select, table, drawer/sheet primitives)
  - Install runtime deps: `@supabase/supabase-js`, `bcryptjs` (or `bcrypt`); dev deps: `vitest`, `fast-check`, `@testing-library/react`
  - Configure Vitest (test environment, path aliases) and add `test` / `build` scripts
  - Wire Plus Jakarta Sans (body) and Space Grotesk (numeric) via `next/font` with system sans-serif fallback
  - Create `.env.local.example` documenting `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and session secret (service-role key server-only)
  - _Requirements: 13.5, 13.6, 13.7_
  - _Design: Technology Stack, Folder Structure, Testing Strategy (PBT setup)_

- [ ] 2. Define database schema, constraints, RLS, and storage (migrations)
  - [x] 2.1 Create `products` table migration with all columns, CHECK constraints, indexes, and `updated_at` trigger
    - Implement every CHECK constraint (price ranges, MOQ ≥ 1, wow_factor 1–10, lead_time 0–365, sort_order ≥ 0, collection code set, personalisation types subset), `UNIQUE(sku)`, `UNIQUE(slug)`, and column DEFAULTs (price 0, moq 1, wow_factor 5, desk_test true, is_active true)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.12_
    - _Design: Data Models → `products` table_
  - [x] 2.2 Add Row-Level Security policies for `products`
    - Enable RLS; add anon SELECT policy `is_active = TRUE`; add no anon write policies (writes denied); rely on service-role bypass for admin
    - _Requirements: 4.9, 4.10, 7.9_
    - _Design: Data Models → Row-Level Security_
  - [x] 2.3 Create `catalog_admins` and `admin_login_attempts` tables with RLS (service-role only)
    - bcrypt `password_hash` column only; lockout tracking columns (attempt_count, window_start, locked_until); enable RLS with no anon/authenticated policies
    - _Requirements: 6.2, 6.8_
    - _Design: Data Models → `catalog_admins`, `admin_login_attempts`_
  - [x] 2.4 Create `catalog-images` public storage bucket
    - Public-read bucket with `{SKU}/` path convention; document supported MIME types and 5 MB limit as the handler contract
    - _Requirements: 9.1, 9.11_
    - _Design: Data Models → Supabase Storage_
  - [ ]* 2.5 Write integration tests for schema constraints and RLS
    - Verify duplicate SKU/slug rejection, out-of-range/invalid-code/invalid-type rejection, defaults, anon read limited to active rows, anon writes denied
    - _Requirements: 4.3, 4.4, 4.9, 4.10, 4.12, 7.9_
    - _Design: Testing Strategy → Integration tests_

- [x] 3. Define domain types and static collection metadata
  - Implement `CollectionCode`, `Collection`, `PersonalisationType`, `Product`, `SortOption`, and `CollectionSummary` types in `src/lib/collections.ts` and `src/lib/products.ts`
  - Implement the 11-collection (A–K) static metadata in `src/data/collections.ts` (code, name, slug, sortOrder) and a row→`Product` mapper
  - _Requirements: 2.1, 4.1, 4.5_
  - _Design: Components and Interfaces → TypeScript domain types; Static collection metadata_

- [x] 4. Implement pricing and WhatsApp pure functions with property tests
  - [x] 4.1 Implement `formatINR(value, fractionDigits?)` in `src/lib/utils.ts`
    - Indian digit grouping via `Intl.NumberFormat('en-IN')`, "₹" prefix, two fraction digits
    - _Requirements: 1.4, 1.7, 2.10, 3.4_
    - _Design: Key Design Decisions (b); Correctness Property 1_
  - [ ]* 4.2 Write property test for INR formatting
    - **Property 1: Indian number formatting** — for any non-negative amount in range, prefixed "₹", Indian grouping, exactly two fraction digits
    - **Validates: Requirements 1.4, 1.7, 2.10, 3.4**
  - [x] 4.3 Implement `encodeEnquiryText` and `buildWhatsAppUrl(variant, {product?, collectionName?})` in `src/lib/utils.ts`
    - Product/collection/general templates against `https://wa.me/919019409590?text=`; percent-encode all dynamic text; return null when product enquiry is missing name/sku/collection/price
    - _Requirements: 2.9, 3.11, 5.1, 5.2, 5.3, 5.4, 5.6_
    - _Design: Components → `EnquiryButton`; Correctness Properties 12, 13, 14_
  - [ ]* 4.4 Write property test for WhatsApp message construction
    - **Property 12: WhatsApp enquiry message construction** — URL-decoded link reproduces the exact template with substituted values
    - **Validates: Requirements 3.11, 5.1, 5.2, 2.9**
  - [ ]* 4.5 Write property test for URL encoding round-trip
    - **Property 13: URL encoding of reserved characters round-trips** — encoded value has no raw reserved chars and decodes back exactly
    - **Validates: Requirements 5.4**
  - [ ]* 4.6 Write property test for enquiry availability guard
    - **Property 14: Enquiry availability guard** — product enquiry produced iff name, SKU, collection, and price are all defined
    - **Validates: Requirements 5.6**

- [x] 5. Implement catalog query/transform pure functions with property tests
  - [x] 5.1 Implement selection/summary helpers in `src/lib/catalog.ts`
    - `selectBestsellers(products, limit=6)` (active + bestseller, clamped); `computeCollectionSummaries(products)` (count + lowest active price); `productsForCollection(products, code)` (active members)
    - _Requirements: 1.2, 1.3, 1.4, 2.2_
    - _Design: Data-access functions; Correctness Properties 2, 3, 4_
  - [ ]* 5.2 Write property test for bestseller selection
    - **Property 2: Bestseller selection is clamped and correct** — at most 6, all active bestsellers, count = min(6, active bestsellers)
    - **Validates: Requirements 1.2, 1.3**
  - [ ]* 5.3 Write property test for collection summary
    - **Property 3: Collection summary lowest price and count** — count = active members; starting price = min active price (absent when none)
    - **Validates: Requirements 1.4**
  - [ ]* 5.4 Write property test for collection active membership
    - **Property 4: Collection page shows only active members** — displayed = matching collection code AND active
    - **Validates: Requirements 2.2**
  - [x] 5.5 Implement search, sort, tag-filter, and ordering helpers in `src/lib/catalog.ts`
    - `searchProducts(products, term)` (trim, 1–100, case-insensitive substring over name/tagline/tags); `sortProducts(products, option)` (price asc/desc, bestsellers-first, newest-first); `filterByTags(products, tags)` (match ≥1 tag); `orderForDisplay(products)` (sort_order asc, then sku asc)
    - _Requirements: 2.3, 2.4, 2.5, 2.6, 4.11_
    - _Design: Components → `FilterBar`; Correctness Properties 5, 6, 7, 16_
  - [ ]* 5.6 Write property test for search filtering
    - **Property 5: Search filtering trims and matches case-insensitively**
    - **Validates: Requirements 2.3**
  - [ ]* 5.7 Write property test for sort options
    - **Property 6: Sort options reorder correctly** — permutation satisfying each option's ordering predicate
    - **Validates: Requirements 2.4, 2.5**
  - [ ]* 5.8 Write property test for tag filtering
    - **Property 7: Tag filtering matches at least one selected tag**
    - **Validates: Requirements 2.6**
  - [ ]* 5.9 Write property test for default display ordering
    - **Property 16: Default display ordering** — non-decreasing by sort_order, ties by ascending SKU, output is a permutation
    - **Validates: Requirements 4.11**

- [x] 6. Implement product-detail, gallery, and related-products pure functions with property tests
  - [x] 6.1 Implement detail/gallery/related helpers in `src/lib/catalog.ts`
    - `buildGallery(imageUrl, galleryImages)` (primary first, then gallery; primary-only when no gallery); `projectDetailFields(product)` (only defined fields); `bulkTiers(product)` (only defined tiers); `relatedProducts(product, all, limit=4)` (same active collection, excludes self, ≤4)
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 9.6_
    - _Design: Components → `ProductGallery`, `ProductDetail`, `BulkPricingNote`; Correctness Properties 8, 9, 10, 11_
  - [ ]* 6.2 Write property test for gallery composition
    - **Property 8: Image gallery composition** — primary then gallery; first stored image is primary
    - **Validates: Requirements 3.2, 3.3, 9.6**
  - [ ]* 6.3 Write property test for detail field projection
    - **Property 9: Product detail field projection** — rendered fields = exactly the defined fields
    - **Validates: Requirements 3.4, 3.5, 3.8**
  - [ ]* 6.4 Write property test for bulk pricing display
    - **Property 10: Bulk pricing display reflects defined tiers**
    - **Validates: Requirements 3.6, 3.7**
  - [ ]* 6.5 Write property test for related products selection
    - **Property 11: Related products selection** — ≤4, excludes self, only same-collection active products
    - **Validates: Requirements 3.9, 3.10**

- [x] 7. Implement validation and CSV pure functions with property tests
  - [x] 7.1 Implement product/price validators in `src/lib/validation.ts`
    - `validateProduct(candidate)` (all field constraints) and `validatePriceValue(value)` (numeric within 0.01–999,999.99 for admin/CSV)
    - _Requirements: 4.2, 4.5, 4.6, 4.7, 4.8, 7.3, 7.8, 8.5, 8.6_
    - _Design: Correctness Properties 15, 17_
  - [ ]* 7.2 Write property test for product field constraint validation
    - **Property 15: Product field constraint validation** — accepts iff all field constraints hold
    - **Validates: Requirements 4.2, 4.5, 4.6, 4.7, 4.8**
  - [ ]* 7.3 Write property test for price-value validation
    - **Property 17: Admin/CSV price-value validation** — accepts iff parses within 0.01–999,999.99
    - **Validates: Requirements 7.3, 7.8, 8.5, 8.6**
  - [x] 7.4 Implement CSV export/import pipeline in `src/lib/csv.ts`
    - `exportPriceCsv(products)` (exact header `sku,price,price_bulk_25,price_bulk_100`, empty cells for undefined bulk); `parsePriceCsv(text)` (header check, reject whole file on bad header); `buildPricePreview(rows, products)` (case-sensitive SKU match, validate values, exclude+report invalid rows with row numbers, preview current vs proposed, preview+excluded = total; no mutation)
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.9_
    - _Design: Components → `PriceEditor`; Correctness Properties 18, 19_
  - [ ]* 7.5 Write property test for CSV export round-trip
    - **Property 18: CSV export round-trip** — parse(export(products)) reproduces sku/price/bulk values; exact header
    - **Validates: Requirements 8.1**
  - [ ]* 7.6 Write property test for CSV import validation, exclusion, and preview accounting
    - **Property 19: CSV import validation, exclusion, and preview accounting** — excludes exactly invalid rows (reported with row numbers); preview + excluded = total; no mutation pre-confirm
    - **Validates: Requirements 8.2, 8.4, 8.5, 8.6, 8.7, 8.9**
  - [ ]* 7.7 Write unit test for CSV header rejection
    - Reject entire file when header is missing/wrong order; no changes applied
    - _Requirements: 8.3_

- [ ] 8. Implement SEO/structured-data and image-management pure functions with property tests
  - [x] 8.1 Implement SEO builders in `src/lib/seo.ts`
    - `pageTitle(page)` template; `productOfferJsonLd(product)` (Offer, INR, omit price when undefined); `collectionItemListJsonLd(collection, products)` (active products in display order, empty list allowed); `buildSitemapUrls(products)` (home + collections + active products, no `/admin`); `ogImageFor(page)` (hero or default, exactly one)
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.9_
    - _Design: Correctness Properties 24, 25, 26, 27, 28_
  - [ ]* 8.2 Write property test for page title templating
    - **Property 24: Page title templating**
    - **Validates: Requirements 10.1**
  - [ ]* 8.3 Write property test for product JSON-LD Offer schema
    - **Property 25: Product JSON-LD Offer schema** — priceCurrency "INR"; price present iff defined, omitted otherwise
    - **Validates: Requirements 10.2, 10.3**
  - [ ]* 8.4 Write property test for collection JSON-LD ItemList schema
    - **Property 26: Collection JSON-LD ItemList schema** — items = active products in display order; empty allowed
    - **Validates: Requirements 10.4, 10.5**
  - [ ]* 8.5 Write property test for sitemap contents and admin exclusion
    - **Property 27: Sitemap contents and admin exclusion**
    - **Validates: Requirements 10.6**
  - [ ]* 8.6 Write property test for Open Graph image per page
    - **Property 28: Exactly one Open Graph image per public page**
    - **Validates: Requirements 10.9**
  - [x] 8.7 Implement image-list logic in `src/lib/images.ts`
    - `canAddImage(currentCount)` (< 5); `validateImageFile(mime, sizeBytes)` (supported type + ≤5 MB); `removeImage(images, index)` with primary promotion (preserve order)
    - _Requirements: 9.3, 9.4, 9.5, 9.8_
    - _Design: Data Models → Storage; Correctness Properties 21, 22, 23_
  - [ ]* 8.8 Write property test for image upload limit enforcement
    - **Property 21: Image upload limit enforcement** — accept iff current count < 5; unchanged at 5
    - **Validates: Requirements 9.3, 9.4**
  - [ ]* 8.9 Write property test for image file type and size validation
    - **Property 22: Image file type and size validation** — accept iff supported MIME and ≤5 MB
    - **Validates: Requirements 9.5**
  - [ ]* 8.10 Write property test for primary image promotion on deletion
    - **Property 23: Primary image promotion on deletion** — deleting primary promotes next, preserves order
    - **Validates: Requirements 9.8**

- [x] 9. Checkpoint - pure library layer complete
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Implement Supabase clients and product data-access layer
  - [x] 10.1 Implement Supabase clients in `src/lib/supabase/`
    - `server.ts` (anon, RLS-bound public reads), `admin.ts` (service-role, server-only), `client.ts` (browser anon)
    - _Requirements: 4.9, 4.10_
    - _Design: Architecture → rendering and data-access strategy_
  - [-] 10.2 Implement data-access functions in `src/lib/products.ts`
    - `getActiveProductsByCollection` (sort_order asc, sku asc), `getActiveProductBySlug`, `getBestsellers`, `getRelatedProducts`, `getCollectionSummaries`, `getAllProductsForAdmin`; compose the pure helpers from tasks 5–6
    - _Requirements: 1.2, 1.4, 2.2, 3.1, 3.9, 3.12, 4.11, 7.1_
    - _Design: Components → Data-access functions_
  - [ ]* 10.3 Write integration tests for data-access RLS behavior
    - Active-only public reads, inactive excluded, admin reads include inactive
    - _Requirements: 4.9, 7.1_
    - _Design: Testing Strategy → Integration tests_

- [x] 11. Implement public catalog UI components
  - [x] 11.1 Implement presentational components: `PriceTag`, `ProductCard`, `ProductGrid`, `CollectionCard`, `BulkPricingNote`, `PersonalisationInfo`, `CategoryNav`, `CollectionHero`
    - Responsive grid (1 / 2 / 3–4 columns); "Starting from" tile; defined-tier bulk note; Space Grotesk gold prices via `PriceTag`
    - _Requirements: 1.4, 1.7, 2.10, 3.4, 3.6, 3.7, 3.8, 12.1, 12.2, 12.3, 13.3, 13.6_
    - _Design: Components → Public components_
  - [x] 11.2 Implement client interaction components: `EnquiryButton`, `FilterBar`, `ProductGallery`
    - `EnquiryButton` opens `buildWhatsAppUrl` result in a new tab, omitted when fields missing, preserves page state on failure; `FilterBar` wires search/sort/tags with empty-state retaining selections; `ProductGallery` renders gallery with placeholder fallback
    - _Requirements: 1.8, 2.3, 2.4, 2.5, 2.6, 2.8, 3.2, 3.3, 5.5, 5.6, 9.10_
    - _Design: Components → Public components (client)_
  - [ ]* 11.3 Write component tests for grid responsiveness and enquiry/empty-state behavior
    - 1/2/3–4 column breakpoints, omitted enquiry when fields missing, empty-state retains search/filter
    - _Requirements: 2.8, 5.6, 12.1, 12.2, 12.3_
    - _Design: Testing Strategy → Snapshot/component tests_

- [ ] 12. Implement public pages with ISR
  - [-] 12.1 Implement root layout, Header, MobileNav, and Footer
    - Fixed navy header with logo, nav, WhatsApp CTA; hamburger menu < 768px; footer with full contact details, collections list, brand; `revalidate = 300` baseline
    - _Requirements: 11.3, 12.4, 12.5, 12.6, 12.7, 12.8, 13.2, 13.8_
    - _Design: Folder Structure; Components → layout_
  - [~] 12.2 Implement homepage (`src/app/page.tsx`, ISR)
    - Hero, bestsellers (4–6, graceful when fewer), 11-collection grid with summaries, 3-step "how it works", bulk pricing banner with general enquiry
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 11.3_
    - _Design: Architecture → rendering; Components_
  - [~] 12.3 Implement collection page (`src/app/[collection]/page.tsx`, ISR + generateStaticParams)
    - Render active members, wire `FilterBar` (search/sort/tags, default Newest), collection enquiry, empty state, navigation to product
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 11.3_
    - _Design: Architecture; Components_
  - [~] 12.4 Implement product detail page (`src/app/product/[slug]/page.tsx`, ISR + generateStaticParams) and `not-found.tsx`
    - Gallery, projected fields, bulk tiers, personalisation, related (≤4), product enquiry; `notFound()` for inactive/nonexistent
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 11.3_
    - _Design: Architecture; Components → `ProductDetail`_
  - [ ]* 12.5 Write unit test for not-found behavior
    - Inactive/nonexistent slug returns not-found response
    - _Requirements: 3.12_
    - _Design: Error Handling_

- [ ] 13. Wire SEO outputs into pages
  - [~] 13.1 Add metadata, titles, JSON-LD, and Open Graph to public pages
    - Use `pageTitle`, `productOfferJsonLd`, `collectionItemListJsonLd`, `ogImageFor` in page `generateMetadata`/render
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.8, 10.9_
    - _Design: Components; Correctness Properties 24, 25, 26, 28_
  - [~] 13.2 Implement `sitemap.ts` and `robots.ts`
    - Sitemap from `buildSitemapUrls` (home + collections + active products, no `/admin`); robots disallows `/admin`
    - _Requirements: 10.6, 10.7_
    - _Design: Folder Structure; Correctness Property 27_

- [~] 14. Checkpoint - public catalog complete
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 15. Implement admin authentication
  - [x] 15.1 Implement bcrypt credential verification and session helpers in `src/lib/auth.ts`
    - bcrypt compare against stored hash; signed httpOnly `Secure` `SameSite=Lax` opaque session token issue/verify
    - _Requirements: 6.1, 6.2, 6.3_
    - _Design: Key Design Decisions (a); Correctness Property 20_
  - [ ]* 15.2 Write property test for password hashing verification round-trip
    - **Property 20: Password hashing verification round-trip** — correct password verifies, any different password fails
    - **Validates: Requirements 6.3**
  - [-] 15.3 Implement lockout tracking against `admin_login_attempts`
    - Count failures per email; lock for 15 minutes after 5 failures in a 15-minute window
    - _Requirements: 6.8_
    - _Design: Data Models → `admin_login_attempts`_
  - [~] 15.4 Implement `/api/auth` route (POST login, DELETE logout) and `AdminLogin` component
    - Empty-field validation; generic error retaining email; lockout message; set/clear session cookie
    - _Requirements: 6.1, 6.4, 6.6, 6.7, 6.8_
    - _Design: API route handlers; Components → `AdminLogin`_
  - [~] 15.5 Implement `middleware.ts` route protection and inactivity timeout
    - Match `/admin/:path*` and mutating `/api/*`; verify session; redirect unauthenticated to login preserving requested path; enforce 30-minute inactivity timeout
    - _Requirements: 6.5, 6.9_
    - _Design: Architecture → middleware_
  - [ ]* 15.6 Write unit tests for empty-field validation, generic error, and lockout counting
    - Empty email/password rejection; field-agnostic error; 5-failure lockout window
    - _Requirements: 6.4, 6.7, 6.8_
    - _Design: Testing Strategy → Unit tests_

- [ ] 16. Implement admin product management
  - [~] 16.1 Implement `/api/products` (GET list, POST create) and `/api/products/[id]` (GET, PATCH, DELETE)
    - Server-side admin session re-verification; uniqueness + range + price validation; atomic rejection of duplicate SKU/slug; reject non-admin writes
    - _Requirements: 4.3, 4.4, 7.2, 7.3, 7.7, 7.8, 7.9_
    - _Design: API route handlers; Error Handling_
  - [~] 16.2 Implement `ProductManager` and `PriceEditor` UI (dashboard)
    - List all products incl. inactive (visual indicator); inline/drawer field + price editing with client validation; toggles for is_active/is_bestseller/is_new with save confirmation
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.8_
    - _Design: Components → Admin components_
  - [ ]* 16.3 Write unit tests for product update validation and uniqueness rejection
    - Duplicate SKU rejection leaves record unchanged; invalid price rejected with retained values
    - _Requirements: 7.7, 7.8_
    - _Design: Error Handling_

- [ ] 17. Implement CSV bulk price import/export with preview
  - [~] 17.1 Add CSV export/import to `/api/products` and wire into `PriceEditor`
    - `GET ?export=csv` (exact header, one row/product); `POST mode=csv-preview` returns preview + excluded count; `POST mode=csv-apply` applies only on confirmation (≤1,000 rows); reuse `src/lib/csv.ts`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9_
    - _Design: API route handlers; Components → `PriceEditor`_
  - [ ]* 17.2 Write integration test for CSV apply throughput and persistence
    - Confirmed apply persists matching products; up to 1,000 rows within 10s
    - _Requirements: 8.8_
    - _Design: Testing Strategy → Integration tests_

- [ ] 18. Implement image upload and management
  - [~] 18.1 Implement `/api/upload` route (POST upload, DELETE image)
    - Validate type/size before write; enforce 5-image-per-SKU limit; store under `{SKU}/`; no partial object on failure; promote primary on deletion; mirror `image_url`/`gallery_images` transactionally
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.7, 9.8, 9.9_
    - _Design: Data Models → Storage; API route handlers_
  - [~] 18.2 Implement `ImageUploader` component and placeholder rendering
    - Upload UI with type/size/limit errors, primary designation, delete confirmation; navy/gold "NV" placeholder when no images
    - _Requirements: 9.2, 9.4, 9.5, 9.6, 9.7, 9.10_
    - _Design: Components → `ImageUploader`_
  - [ ]* 18.3 Write integration tests for upload/delete path conventions and limits
    - `{SKU}/` storage path, 5-image rejection, invalid type/size rejection, primary promotion, public URL readability
    - _Requirements: 9.1, 9.2, 9.4, 9.5, 9.7, 9.11_
    - _Design: Testing Strategy → Integration tests_

- [~] 19. Checkpoint - admin panel complete
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 20. Implement seed data for 120 products across 11 collections
  - [x] 20.1 Author `src/data/products-seed.ts` with all 120 products
    - Use full brand-voice descriptions for collections A, B, C (provided) and author rich brand-voice descriptions for D–K from the provided SKU/name lists; placeholder prices (real prices arrive later via CSV import); valid collection codes, slugs, tags, flags, sort orders
    - _Requirements: 2.1, 4.1, 4.5, 4.12_
    - _Design: Static collection metadata; Data Models_
  - [-] 20.2 Implement idempotent seed script to load products into Supabase
    - Upsert by SKU via service-role client; safe to re-run; validates each record with `validateProduct` before insert
    - _Requirements: 4.1, 4.3, 4.12_
    - _Design: Data Models; Components → Data-access_
  - [ ]* 20.3 Write unit test verifying seed dataset integrity
    - 120 products, every record passes `validateProduct`, unique SKUs/slugs, all 11 collections represented
    - _Requirements: 2.1, 4.3, 4.4_

- [ ] 21. Implement image-folder ingestion utility
  - [-] 21.1 Implement a CLI/script that maps image folders to SKUs and uploads to `catalog-images`
    - Map folder name → SKU code; upload up to 5 images per SKU under `{SKU}/`; reuse `validateImageFile` and the 5-image limit; set primary = first image; update `image_url`/`gallery_images`; report skipped/over-limit/invalid files
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
    - _Design: Data Models → Storage; Correctness Properties 21, 22_
  - [ ]* 21.2 Write unit test for folder→SKU mapping and per-SKU cap
    - Correct SKU resolution, ≤5 enforced, invalid files excluded
    - _Requirements: 9.3, 9.4, 9.5_

- [ ] 22. Apply branding theme and responsive polish
  - Apply Tailwind theme tokens (Warm White #FAFAF8, Cream #F5F0E8, Navy #1A1A2E, Gold #C4A35A, Body #333333, Card Border #EDE9E3, Success Green #10B981); confirm Plus Jakarta Sans / Space Grotesk with system fallback; ensure logo in header on every page; verify breakpoints across pages
    - _Requirements: 12.1, 12.2, 12.3, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_
    - _Design: Requirements Traceability → 12, 13_
  - [ ]* 22.1 Write snapshot/component tests for branding tokens and responsive layout
    - Color/font tokens applied, header logo present, grid columns per breakpoint
    - _Requirements: 12.1, 12.2, 12.3, 13.1, 13.2, 13.3, 13.8_
    - _Design: Testing Strategy → Snapshot/component tests_

- [ ] 23. Final integration and build verification
  - Wire all pages, components, API routes, middleware, seed, and ingestion together; run the full test suite (unit + property + integration); run the production build and resolve type/lint/build errors; verify ISR config (`revalidate = 300`) and `next/image` optimization are in place
    - _Requirements: 11.1, 11.3, 11.4, 11.5, 11.6_
    - _Design: Architecture; Testing Strategy_
  - [ ]* 23.1 Write integration test for ISR revalidation resilience
    - Stale-while-revalidate serves last good page; regeneration failure retains prior cache
    - _Requirements: 11.5, 11.6_
    - _Design: Error Handling; Testing Strategy_

## Notes

- Tasks marked with `*` are optional (tests) and can be skipped for a faster MVP; core implementation sub-tasks are never optional.
- Each task references specific requirement sub-clauses and design sections for traceability.
- All 28 correctness properties from the design are covered by exactly one `fast-check` property test each (≥100 iterations), tagged `// Feature: neon-visuals-catalog, Property {number}: {property_text}`, and placed next to the pure function they validate to catch errors early.
- Infrastructure-bound criteria (RLS, ISR, Storage I/O, auth flow, throughput) are covered by integration tests; responsive/branding criteria by snapshot/component tests — consistent with the design's Testing Strategy.
- Real product prices and product images are supplied by the user after the build: load prices via the CSV import (task 17) and images via the ingestion utility (task 21). Placeholder prices are seeded in task 20.
- Out of scope for these coding tasks (optional manual follow-ups, not primary tasks): creating the Supabase project/keys, connecting the custom domain `catalog.neonvisuals.in`, and Vercel dashboard deployment configuration.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["2.1", "3"] },
    { "id": 1, "tasks": ["2.2", "2.3", "2.4", "2.5", "4.1", "4.3", "5.1", "5.5", "6.1", "7.1", "7.4", "8.1", "8.7", "15.1"] },
    { "id": 2, "tasks": ["4.2", "4.4", "4.5", "4.6", "5.2", "5.3", "5.4", "5.6", "5.7", "5.8", "5.9", "6.2", "6.3", "6.4", "6.5", "7.2", "7.3", "7.5", "7.6", "7.7", "8.2", "8.3", "8.4", "8.5", "8.6", "8.8", "8.9", "8.10", "10.1", "15.2"] },
    { "id": 3, "tasks": ["10.2"] },
    { "id": 4, "tasks": ["10.3", "11.1", "11.2"] },
    { "id": 5, "tasks": ["11.3", "12.1"] },
    { "id": 6, "tasks": ["12.2", "12.3", "12.4"] },
    { "id": 7, "tasks": ["12.5", "13.1", "13.2"] },
    { "id": 8, "tasks": ["15.3", "15.4"] },
    { "id": 9, "tasks": ["15.5", "15.6", "16.1"] },
    { "id": 10, "tasks": ["16.2", "17.1", "18.1"] },
    { "id": 11, "tasks": ["16.3", "17.2", "18.2", "18.3"] },
    { "id": 12, "tasks": ["20.1", "21.1"] },
    { "id": 13, "tasks": ["20.2", "21.2"] },
    { "id": 14, "tasks": ["20.3", "22"] },
    { "id": 15, "tasks": ["22.1", "23"] },
    { "id": 16, "tasks": ["23.1"] }
  ]
}
```
