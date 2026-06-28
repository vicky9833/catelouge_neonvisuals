# Neon Visuals - Digital Catalogue

A premium digital product catalogue for **Neon Visuals**, an Employee Experience Studio in Bangalore. This is a pricing companion to the main studio site at [neonvisuals.in](https://neonvisuals.in). It presents 120+ personalised gifting and recognition products across 11 collections, shows single-unit and bulk pricing, and routes all enquiries to WhatsApp (no cart or checkout).

Tagline: *Crafted with Intention. Remembered with Pride.*

## Tech stack

- Next.js 15 (App Router, React Server Components, TypeScript)
- Tailwind CSS v4 + shadcn/ui
- Supabase (PostgreSQL, Storage) for product data, pricing, and image hosting
- Vercel for hosting
- Fonts: Plus Jakarta Sans (body), Space Grotesk (numbers/prices)

## Local setup

```bash
npm install
cp .env.local.example .env.local   # then fill in real values
npm run dev
```

Open http://localhost:3000

### Required environment variables

| Variable | Notes |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (public) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/publishable key (public, RLS-bound) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key - SERVER ONLY, never exposed to the browser |
| `SESSION_SECRET` | Secret used to sign the admin httpOnly session cookie |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | WhatsApp number for enquiry deep links (e.g. 919019409590) |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL for sitemap / robots / Open Graph |

`.env.local` is git-ignored and must never be committed.

## Database

SQL migrations live in `supabase/migrations/` (apply in order):

1. `0001_products.sql` - products table + constraints
2. `0002_products_rls.sql` - public read RLS policy
3. `0003_admins.sql` - admin + lockout tables
4. `0004_storage_catalog_images.sql` - public `catalog-images` storage bucket
5. `0005_table_grants.sql` - table-level grants (service_role DML, anon read)

## Useful scripts

```bash
npm run seed            # upsert the 120 products (idempotent; does not touch images)
npm run ingest-mapped   # upload product photos and set image_url / gallery_images
npm run build           # production build
npm run typecheck       # tsc --noEmit
```

## Admin

The admin panel lives at `/admin`. Create an admin by inserting a bcrypt-hashed
password into the `catalog_admins` table. Prices are managed in the dashboard,
including CSV export/import with a change-preview before apply.

## Deployment (Vercel)

1. Import the repository into Vercel.
2. Set the environment variables listed above in the Vercel project settings.
3. Deploy. Public pages use ISR (5-minute revalidation), so price and image
   changes propagate automatically.
