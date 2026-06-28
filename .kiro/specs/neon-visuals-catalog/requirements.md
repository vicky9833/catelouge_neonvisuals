# Requirements Document

## Introduction

Neon Visuals is a premium corporate gifting studio ("Employee Experience Studio") in Bangalore, India, specialising in personalised corporate gifts where every product carries the recipient's name. Personalisation is the core of the product, not an optional add-on.

This specification defines a standalone premium digital product catalog website deployed at `catalog.neonvisuals.in`. Unlike the enquiry-only main site (`neonvisuals.in`), this catalog publicly displays prices and is shared with qualified clients who have already spoken with the team. The catalog presents 120+ products across 11 collections (A–K), shows single-unit prices with Indian number formatting (e.g., ₹1,49,999), surfaces bulk pricing tiers (25+, 100+) where available, and routes all purchase intent to WhatsApp. There is no cart, checkout, or payment.

The system includes a public catalog (homepage, 11 collection pages, 120 product detail pages), WhatsApp enquiry integration, an authenticated admin panel for product and price management (including CSV-based bulk price updates), Supabase-backed data and image storage, SEO/performance optimisation, and responsive design.

Primary users are HR managers at funded Bangalore startups (50–500 employees) browsing and enquiring, plus an internal Admin (the founder) managing catalog content.

Tech stack (pre-selected): Next.js 15 (App Router, Server Components, TypeScript), Tailwind CSS v4 + shadcn/ui, Supabase (PostgreSQL, Auth, Storage), Vercel hosting, Plus Jakarta Sans (body) and Space Grotesk (numbers/prices).

## Glossary

- **Catalog_System**: The standalone catalog web application deployed at `catalog.neonvisuals.in`, including its public pages and backend services.
- **Public_Visitor**: An unauthenticated user (typically an HR manager) browsing the public catalog.
- **Admin**: An authenticated internal user (the founder) who manages products, prices, and images via the admin panel.
- **Product**: A single sellable item in the catalog, identified by a unique SKU, belonging to exactly one Collection.
- **Collection**: One of 11 product groupings identified by a single-letter code (A–K) with a name and a set of member Products.
- **SKU**: A unique alphanumeric stock keeping unit string that uniquely identifies a Product.
- **Single_Unit_Price**: The price for one unit of a Product, displayed publicly.
- **Bulk_Price_25**: The per-unit price for an order quantity of 25 or more units, when defined for a Product.
- **Bulk_Price_100**: The per-unit price for an order quantity of 100 or more units, when defined for a Product.
- **Personalisation**: The act of adding a recipient's name or identifier to a Product using one or more Personalisation_Types.
- **Personalisation_Type**: A method of personalisation; one of `laser_engrave`, `embroidery`, `print`, or `deboss`.
- **MOQ**: Minimum Order Quantity for a Product.
- **Indian_Number_Format**: Currency formatting using the Indian digit grouping system (lakh/crore), e.g., ₹1,49,999.
- **WhatsApp_Enquiry**: An action that opens WhatsApp with a pre-filled, context-specific message using the link format `https://wa.me/919019409590?text={encoded message}`.
- **Placeholder_Image**: A generated fallback image (navy background, gold "NV" monogram, Product name) shown when a Product has no stored images.
- **Catalog_Storage**: The Supabase Storage public bucket named `catalog-images`, where images are organised under `{SKU}/` paths.
- **Admin_Account**: A record in the `catalog_admins` table holding an Admin email and bcrypt-hashed password.
- **RLS**: Row-Level Security policies in Supabase PostgreSQL controlling row access.
- **ISR**: Incremental Static Regeneration provided by Next.js for periodically refreshing statically generated pages.
- **JSON_LD**: JSON-LD structured data embedded in pages for search engines.
- **CSV_Price_File**: A comma-separated file with columns `sku`, `price`, `price_bulk_25`, `price_bulk_100` used for bulk price updates.

## Requirements

### Requirement 1: Homepage

**User Story:** As a Public_Visitor, I want a homepage that introduces the studio and surfaces key collections and products, so that I can quickly understand the offering and start browsing.

#### Acceptance Criteria

1. WHEN a Public_Visitor requests the homepage, THE Catalog_System SHALL render, within 3 seconds, a hero section, a bestsellers section, a grid of all 11 Collections, a "how it works" section containing exactly 3 steps, and a bulk pricing banner.
2. WHEN a Public_Visitor requests the homepage, THE Catalog_System SHALL display in the bestsellers section between 4 and 6 inclusive Products where `is_bestseller` is true and `is_active` is true.
3. IF fewer than 4 Products have `is_bestseller` true and `is_active` true, THEN THE Catalog_System SHALL display all such Products and SHALL NOT display the bestsellers section as incomplete or broken.
4. THE Catalog_System SHALL display each of the 11 Collections in the collection grid with its collection code, collection name, Product count, and lowest single-unit price of its active Products in Indian_Number_Format prefixed with "Starting from".
5. WHEN a Public_Visitor selects a Collection from the collection grid, THE Catalog_System SHALL navigate to that Collection's page within 2 seconds.
6. WHEN a Public_Visitor selects the bulk pricing banner call-to-action, THE Catalog_System SHALL initiate a general WhatsApp_Enquiry.
7. THE Catalog_System SHALL display single-unit prices in the bestsellers section using Indian_Number_Format with two decimal places.
8. IF a general WhatsApp_Enquiry fails to open, THEN THE Catalog_System SHALL preserve the current homepage state without navigating away.

### Requirement 2: Collection Pages

**User Story:** As a Public_Visitor, I want a page for each collection with search, sort, and filter, so that I can find relevant products within a category.

#### Acceptance Criteria

1. THE Catalog_System SHALL provide one page for each of the 11 Collections (A Welcome & Onboarding, B Milestone & Anniversary, C CEO & Leadership, D Festive & Seasonal, E Client Appreciation, F Experience Kits, G Tech-Forward & Digital, H Sustainability & Eco, I Events & General Gifts, J College Events, K Visiting Cards & Stationery).
2. WHEN a Public_Visitor requests a Collection page, THE Catalog_System SHALL display only Products belonging to that Collection where `is_active` is true.
3. WHEN a Public_Visitor enters a search term of 1 to 100 characters on a Collection page, THE Catalog_System SHALL trim leading and trailing whitespace from the term and display only the active Products in that Collection whose name, tagline, or tags contain the term as a case-insensitive substring.
4. WHEN a Public_Visitor selects a sort option on a Collection page, THE Catalog_System SHALL reorder the displayed Products according to the selected option, where "Price Low→High" orders by ascending single-unit price, "Price High→Low" orders by descending single-unit price, "Bestsellers" orders Products with `is_bestseller` true first, and "Newest" orders Products with `is_new` true first.
5. WHEN a Public_Visitor first loads a Collection page without selecting a sort option, THE Catalog_System SHALL apply the "Newest" sort order by default.
6. WHEN a Public_Visitor applies one or more tag filters on a Collection page, THE Catalog_System SHALL display only the active Products in that Collection that match at least one of the selected tags.
7. WHEN a Public_Visitor selects a Product on a Collection page, THE Catalog_System SHALL navigate to that Product's detail page.
8. IF a Collection page produces no matching Products after a search or filter, THEN THE Catalog_System SHALL display an empty-state message indicating no products match the current criteria and SHALL retain the active search term and filter selections.
9. WHEN a Public_Visitor selects the collection enquiry action on a Collection page, THE Catalog_System SHALL initiate a collection WhatsApp_Enquiry that includes the collection name.
10. THE Catalog_System SHALL display each Product's single-unit price on the Collection page using Indian_Number_Format.

### Requirement 3: Product Detail Pages

**User Story:** As a Public_Visitor, I want a detailed page for each product, so that I can review pricing, personalisation, specifications, and related items before enquiring.

#### Acceptance Criteria

1. THE Catalog_System SHALL provide one detail page for each active Product.
2. WHEN a Public_Visitor requests an active Product detail page, THE Catalog_System SHALL display an image gallery containing the Product's primary image and all defined gallery images.
3. IF a Public_Visitor requests an active Product detail page for a Product that has a primary image but no defined gallery images, THEN THE Catalog_System SHALL display the image gallery containing only the primary image.
4. WHEN a Public_Visitor requests an active Product detail page, THE Catalog_System SHALL display the Product name, tagline, description, single-unit price in Indian_Number_Format, Personalisation information, materials, dimensions, weight, lead time, and MOQ.
5. IF a Public_Visitor requests an active Product detail page for which any of the fields tagline, description, materials, dimensions, weight, lead time, or MOQ is not defined, THEN THE Catalog_System SHALL omit each undefined field and display all remaining defined fields.
6. WHERE a Product has a defined Bulk_Price_25 or Bulk_Price_100, THE Catalog_System SHALL display each defined bulk pricing tier in Indian_Number_Format alongside the single-unit price.
7. WHERE a Product has no defined Bulk_Price_25 and no defined Bulk_Price_100, THE Catalog_System SHALL display the single-unit price without a bulk pricing section.
8. THE Catalog_System SHALL display the Product's Personalisation_Types and personalisation pricing information on the Product detail page.
9. WHEN a Public_Visitor requests an active Product detail page, THE Catalog_System SHALL display up to 4 related Products belonging to the same Collection, excluding the requested Product.
10. IF a Public_Visitor requests an active Product detail page for a Product whose Collection contains no other active Products, THEN THE Catalog_System SHALL omit the related Products section.
11. WHEN a Public_Visitor selects the product enquiry action on a Product detail page, THE Catalog_System SHALL initiate a product WhatsApp_Enquiry that includes the Product name, SKU, collection name, and listed single-unit price.
12. IF a Public_Visitor requests a detail page for a Product that is not active or does not exist, THEN THE Catalog_System SHALL return a not-found response indicating the requested Product is unavailable.

### Requirement 4: Product Data Model

**User Story:** As an Admin, I want a structured product data model with public read access controls, so that product information is consistent and only appropriate data is exposed publicly.

#### Acceptance Criteria

1. THE Catalog_System SHALL store each Product with the following attributes: SKU, name, slug, tagline, description, collection code, collection name, single-unit price, Bulk_Price_25, Bulk_Price_100, personalisation base price, personalisation premium price, materials, dimensions, weight, lead time, MOQ, Personalisation_Types, primary image reference, gallery image references, wow_factor, desk_test flag, `is_new` flag, `is_bestseller` flag, `is_active` flag, tags, sort order, and SEO meta fields.
2. THE Catalog_System SHALL constrain each Product's monetary fields (single-unit price, Bulk_Price_25, Bulk_Price_100, personalisation base price, personalisation premium price) to values from 0.00 to 999,999,999.99 inclusive, MOQ to integers of 1 or greater, wow_factor to integers from 1 to 10 inclusive, lead time to 0 to 365 business days, and sort order to non-negative integers.
3. IF an attempt is made to store a Product with a SKU that duplicates an existing Product's SKU, THEN THE Catalog_System SHALL reject the operation and leave existing Product records unchanged.
4. IF an attempt is made to store a Product with a slug that duplicates an existing Product's slug, THEN THE Catalog_System SHALL reject the operation and leave existing Product records unchanged.
5. THE Catalog_System SHALL assign each Product to exactly one Collection identified by a collection code in the set {A, B, C, D, E, F, G, H, I, J, K}.
6. IF an attempt is made to store a Product with a collection code outside the set {A, B, C, D, E, F, G, H, I, J, K}, THEN THE Catalog_System SHALL reject the operation.
7. THE Catalog_System SHALL restrict each Product's Personalisation_Types to values in the set {laser_engrave, embroidery, print, deboss}.
8. IF an attempt is made to store a Product with a Personalisation_Type outside the set {laser_engrave, embroidery, print, deboss}, THEN THE Catalog_System SHALL reject the operation.
9. WHERE a request originates from a Public_Visitor, THE Catalog_System SHALL grant read access through RLS only to Products where `is_active` is true.
10. IF a request from a Public_Visitor attempts any write operation on Product data, THEN THE Catalog_System SHALL deny the operation through RLS.
11. WHEN the Catalog_System orders Products for display within a Collection, THE Catalog_System SHALL order them by ascending sort order attribute and SHALL break ties by ascending SKU.
12. WHEN a Product is created without explicit values for price, MOQ, wow_factor, desk_test, or `is_active`, THE Catalog_System SHALL apply the defaults price 0, MOQ 1, wow_factor 5, desk_test true, and `is_active` true.

### Requirement 5: WhatsApp Enquiry Integration

**User Story:** As a Public_Visitor, I want enquiry buttons that open WhatsApp with relevant context, so that I can start a conversation about products without a cart or checkout.

#### Acceptance Criteria

1. WHEN a Public_Visitor initiates a product WhatsApp_Enquiry, THE Catalog_System SHALL open, in a new browser tab or window, WhatsApp using the link format `https://wa.me/919019409590?text={encoded message}` where the URL-decoded message equals the template "Hi! I'm interested in {name} (SKU: {sku}) from your {collection} collection. Listed at ₹{price}/unit. Can you share bulk pricing and customisation options?" with {name} set to the Product name, {sku} set to the Product SKU, {collection} set to the collection name, and {price} set to the listed single-unit price in Indian_Number_Format.
2. WHEN a Public_Visitor initiates a collection WhatsApp_Enquiry, THE Catalog_System SHALL open, in a new browser tab or window, WhatsApp using the link format `https://wa.me/919019409590?text={encoded message}` with a URL-encoded message containing the collection name.
3. WHEN a Public_Visitor initiates a general WhatsApp_Enquiry, THE Catalog_System SHALL open, in a new browser tab or window, WhatsApp using the link format `https://wa.me/919019409590?text={encoded message}` with a URL-encoded fixed message that contains no Product, SKU, collection, or price values.
4. THE Catalog_System SHALL URL-encode all dynamic text included in a WhatsApp_Enquiry message such that reserved characters (including space, &, ?, =, #, +, and newline) are percent-encoded before being placed in the link.
5. THE Catalog_System SHALL present product, collection, and general enquiry actions without any cart, checkout, or payment capability.
6. IF a Public_Visitor initiates a product WhatsApp_Enquiry for a Product missing a name, SKU, collection name, or single-unit price, THEN THE Catalog_System SHALL omit the enquiry action for that Product and SHALL NOT open WhatsApp.

### Requirement 6: Admin Authentication

**User Story:** As an Admin, I want to log in securely with email and password, so that only authorised users can manage the catalog.

#### Acceptance Criteria

1. WHEN an Admin submits credentials matching an Admin_Account in the `catalog_admins` table, THE Catalog_System SHALL authenticate the Admin, establish an authenticated session via an httpOnly session cookie, and grant access to the admin panel within 5 seconds.
2. THE Catalog_System SHALL store each Admin_Account password only as a bcrypt hash and SHALL NOT store the plaintext password.
3. WHEN the Catalog_System verifies an Admin password, THE Catalog_System SHALL compare the submitted password against the stored bcrypt hash and SHALL grant authentication only if the comparison matches.
4. IF an Admin submits credentials that do not match any Admin_Account, THEN THE Catalog_System SHALL deny access, retain the submitted email value in the login form, and display a generic authentication error message indicating the email or password is incorrect without revealing which field was incorrect.
5. IF an unauthenticated user requests any admin panel route, THEN THE Catalog_System SHALL redirect the user to the admin login page and, upon subsequent successful authentication, SHALL redirect the user to the originally requested route.
6. WHEN an authenticated Admin requests to log out, THE Catalog_System SHALL terminate the Admin session, invalidate the session cookie, and redirect to the admin login page.
7. IF an Admin submits a login request with an empty email field or an empty password field, THEN THE Catalog_System SHALL reject the request, deny access, and display a validation error message indicating the required field is missing.
8. IF an Admin submits invalid credentials 5 consecutive times for the same email within a 15-minute window, THEN THE Catalog_System SHALL deny further login attempts for that email for 15 minutes and display an error message indicating the account is temporarily locked.
9. WHILE an Admin session has been inactive for 30 minutes, THE Catalog_System SHALL terminate the session, invalidate the session cookie, and require re-authentication on the next admin panel request.

### Requirement 7: Admin Product Management

**User Story:** As an Admin, I want a dashboard to view and edit products, so that I can keep catalog content and prices accurate.

#### Acceptance Criteria

1. WHEN an authenticated Admin requests the admin dashboard, THE Catalog_System SHALL display, within 3 seconds, a list of all Products including inactive Products, where each row shows SKU, Name, Collection, and single-unit price, and inactive Products are shown with a visual indicator distinguishing them from active Products.
2. WHEN an Admin edits a Product field through inline or drawer editing and saves, THE Catalog_System SHALL persist the updated value to the Product record within 3 seconds and display a confirmation indication that the save succeeded.
3. WHEN an Admin edits a Product's single-unit price, Bulk_Price_25, Bulk_Price_100, personalisation base price, or personalisation premium price with a value between 0.00 and 999,999.99 inclusive and saves, THE Catalog_System SHALL persist the updated price values to the Product record within 3 seconds and display a confirmation indication that the save succeeded.
4. WHEN an Admin toggles a Product's `is_active` flag, THE Catalog_System SHALL persist the updated flag value within 3 seconds and reflect the new value in the dashboard list.
5. WHEN an Admin toggles a Product's `is_bestseller` flag, THE Catalog_System SHALL persist the updated flag value within 3 seconds and reflect the new value in the dashboard list.
6. WHEN an Admin toggles a Product's `is_new` flag, THE Catalog_System SHALL persist the updated flag value within 3 seconds and reflect the new value in the dashboard list.
7. IF an Admin submits a Product update with a SKU that duplicates another Product's SKU, THEN THE Catalog_System SHALL reject the entire update, retain the existing Product record unchanged, and display a validation error indicating the SKU is already in use.
8. IF an Admin submits a Product price update with a non-numeric value, a negative value, or a value greater than 999,999.99, THEN THE Catalog_System SHALL reject the update, retain the existing price values unchanged, and display a validation error indicating the price value is invalid.
9. IF a request to create, edit, or delete a Product originates from a user that is not an authenticated Admin, THEN THE Catalog_System SHALL reject the write request and leave all Product records unchanged.

### Requirement 8: Bulk Price Update via CSV

**User Story:** As an Admin, I want to export and import product prices as a CSV with a change preview, so that I can update many prices at once safely.

#### Acceptance Criteria

1. WHEN an Admin requests a price export, THE Catalog_System SHALL produce a UTF-8 encoded CSV_Price_File with a header row `sku,price,price_bulk_25,price_bulk_100` in that exact column order, followed by one row per Product, leaving bulk price columns empty for Products without a defined bulk tier.
2. WHEN an Admin uploads a CSV_Price_File, THE Catalog_System SHALL validate that each row's `sku` exactly and case-sensitively matches an existing Product SKU.
3. IF an uploaded CSV_Price_File does not contain the header row `sku,price,price_bulk_25,price_bulk_100` in that exact order, THEN THE Catalog_System SHALL reject the entire file and report the header error without applying any changes.
4. IF an uploaded CSV_Price_File contains a `sku` that does not match any existing Product, THEN THE Catalog_System SHALL report the invalid SKU with its row number and exclude that row from the applied changes.
5. IF an uploaded CSV_Price_File contains a `price` value that is non-numeric, negative, or outside 0.01 to 999,999.99 inclusive, THEN THE Catalog_System SHALL report the invalid value with its row number and exclude that row from the applied changes.
6. IF an uploaded CSV_Price_File contains a non-empty `price_bulk_25` or `price_bulk_100` value that is non-numeric, negative, or outside 0.01 to 999,999.99 inclusive, THEN THE Catalog_System SHALL report the invalid value with its row number and exclude that row from the applied changes.
7. WHEN an Admin uploads a CSV_Price_File, THE Catalog_System SHALL display a change preview showing each valid affected Product's current and proposed `price`, `price_bulk_25`, and `price_bulk_100` values, along with the count of excluded rows, before any change is applied.
8. WHEN an Admin confirms the change preview, THE Catalog_System SHALL apply the proposed price values to the matching Products, completing up to 1,000 rows within 10 seconds.
9. WHILE an Admin has not confirmed the change preview, THE Catalog_System SHALL leave all Product price values unchanged.

### Requirement 9: Image Handling

**User Story:** As an Admin, I want to upload and manage product images in organised storage, and as a Public_Visitor I want a consistent fallback when images are missing, so that the catalog always looks complete.

#### Acceptance Criteria

1. THE Catalog_System SHALL store Product images in Catalog_Storage under paths of the form `{SKU}/`.
2. WHEN an Admin uploads an image for a Product, THE Catalog_System SHALL store the image in Catalog_Storage under that Product's `{SKU}/` path and confirm the upload to the Admin.
3. THE Catalog_System SHALL allow a maximum of 5 images per Product SKU.
4. IF an Admin attempts to upload an image that would exceed the maximum of 5 images for a Product SKU, THEN THE Catalog_System SHALL reject the additional upload, retain the existing 5 stored images unchanged, and display an error message indicating the 5-image limit has been reached.
5. WHEN an Admin uploads a file that is not a supported image type or whose size exceeds 5 MB, THE Catalog_System SHALL reject that file, store no part of it in Catalog_Storage, and display an error message indicating the file type or size is invalid.
6. THE Catalog_System SHALL treat the first stored image of a Product as the primary image and all remaining stored images as gallery images.
7. WHEN an Admin deletes a Product image, THE Catalog_System SHALL remove the image from Catalog_Storage within 5 seconds and confirm the deletion to the Admin.
8. WHEN an Admin deletes the primary image of a Product that has at least one remaining image, THE Catalog_System SHALL designate the next remaining image as the primary image.
9. IF a storage operation fails during an image upload, THEN THE Catalog_System SHALL store no partial image in Catalog_Storage and display an error message indicating the upload did not complete.
10. IF a Product has no stored images, THEN THE Catalog_System SHALL display a Placeholder_Image consisting of a navy background, a gold "NV" monogram, and the Product name.
11. THE Catalog_System SHALL serve images from Catalog_Storage through publicly readable URLs.

### Requirement 10: SEO and Structured Data

**User Story:** As the studio owner, I want SEO metadata and structured data on catalog pages, so that products are discoverable and presented correctly in search results while admin pages stay private.

#### Acceptance Criteria

1. WHEN the Catalog_System renders any public page, THE Catalog_System SHALL set the page title using the template "{Page} | Neon Visuals Catalog — Premium Corporate Gifting", where {Page} is the name of the rendered page.
2. WHEN the Catalog_System renders a Product detail page for a Product that has a defined price, THE Catalog_System SHALL embed JSON_LD using the Offer schema with priceCurrency set to "INR".
3. IF the Catalog_System renders a Product detail page for a Product that has no defined price, THEN THE Catalog_System SHALL embed JSON_LD using the Offer schema and omit the price field rather than emitting an empty or zero price.
4. WHEN the Catalog_System renders a Collection page, THE Catalog_System SHALL embed JSON_LD using the ItemList schema listing only the Collection's active Products in display order.
5. WHEN the Catalog_System renders a Collection page that contains zero active Products, THE Catalog_System SHALL embed JSON_LD using the ItemList schema with an empty item list.
6. WHEN the Catalog_System generates a sitemap, THE Catalog_System SHALL include the homepage, every Collection page, and every active Product detail page, and SHALL exclude all `/admin` routes.
7. THE Catalog_System SHALL serve a robots.txt that disallows crawling of all `/admin` routes.
8. WHEN the Catalog_System renders a Product detail page, THE Catalog_System SHALL provide an Open Graph image set to the Product's hero image.
9. IF the Catalog_System renders a public page for which no hero image is available, THEN THE Catalog_System SHALL provide a default Open Graph image so that every public page exposes exactly one Open Graph image.

### Requirement 11: Performance and Content Freshness

**User Story:** As a Public_Visitor, I want fast pages that reflect recent price changes, so that I see accurate information without long load times.

#### Acceptance Criteria

1. THE Catalog_System SHALL serve Product images using Next.js Image optimization with responsive sizing and lazy loading for images below the initial viewport.
2. WHEN a Public_Visitor requests a public catalog page, THE Catalog_System SHALL return the initial HTML response within 2 seconds at the 95th percentile under a load of up to 100 concurrent requests.
3. THE Catalog_System SHALL render public catalog pages using ISR with a revalidation interval of 300 seconds (5 minutes).
4. WHEN an Admin updates a Product price and the ISR revalidation interval of 300 seconds elapses before the next request, THE Catalog_System SHALL serve the updated price on the corresponding public pages.
5. WHILE an ISR revalidation is in progress, THE Catalog_System SHALL serve the most recently cached page version to Public_Visitors so that no request is blocked.
6. IF an ISR revalidation fails to regenerate a page, THEN THE Catalog_System SHALL continue serving the last successfully generated page version and SHALL retain the prior cached content without returning an error to the Public_Visitor.

### Requirement 12: Responsive Design and Navigation

**User Story:** As a Public_Visitor, I want the catalog to adapt to my device with clear navigation, so that I can browse comfortably on mobile, tablet, or desktop.

#### Acceptance Criteria

1. WHILE a Public_Visitor views the catalog on a mobile viewport with a width of less than 768 pixels, THE Catalog_System SHALL display Product grids in exactly 1 column.
2. WHILE a Public_Visitor views the catalog on a tablet viewport with a width from 768 pixels to 1023 pixels, THE Catalog_System SHALL display Product grids in exactly 2 columns.
3. WHILE a Public_Visitor views the catalog on a desktop viewport with a width of 1024 pixels or greater, THE Catalog_System SHALL display Product grids in 3 to 4 columns.
4. THE Catalog_System SHALL display a header containing the brand logo, navigation links, and a WhatsApp call-to-action linking to WhatsApp number +91 9019409590.
5. WHILE a Public_Visitor scrolls the catalog page vertically, THE Catalog_System SHALL keep the header fixed and fully visible at the top of the viewport.
6. WHILE a Public_Visitor views the catalog on a mobile viewport with a width of less than 768 pixels, THE Catalog_System SHALL display navigation links collapsed within a hamburger menu control.
7. WHEN a Public_Visitor activates the hamburger menu control, THE Catalog_System SHALL display the navigation links.
8. THE Catalog_System SHALL display a footer containing the studio WhatsApp number +91 9019409590, phone number +91 9019409590, email contact@neonvisuals.com, Instagram handle @neonvisuals.co, website link neonvisuals.in, the collections list, and the brand name.

### Requirement 13: Brand Presentation

**User Story:** As the studio owner, I want consistent premium branding across the catalog, so that the experience reflects the Neon Visuals brand.

#### Acceptance Criteria

1. THE Catalog_System SHALL render page backgrounds using Warm White #FAFAF8 and section backgrounds using Cream #F5F0E8.
2. THE Catalog_System SHALL render header backgrounds using Navy #1A1A2E.
3. THE Catalog_System SHALL render accents, call-to-action elements, and price text using Gold #C4A35A.
4. THE Catalog_System SHALL render body text using Body text colour #333333, card borders using Card Border #EDE9E3, and success indicators using Success Green #10B981.
5. THE Catalog_System SHALL render body text using the Plus Jakarta Sans font.
6. THE Catalog_System SHALL render numeric values and prices using the Space Grotesk font.
7. IF the Plus Jakarta Sans or Space Grotesk font fails to load, THEN THE Catalog_System SHALL render the affected text using the default system sans-serif font.
8. WHEN any catalog page is displayed, THE Catalog_System SHALL display the Neon Visuals brand logo (gold gift-box-in-cupped-hands on a black background) in the header on every page.
