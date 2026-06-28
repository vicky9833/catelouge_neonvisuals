-- Migration: 0004_storage_catalog_images
-- Creates the public `catalog-images` Supabase Storage bucket and its read policy.
--
-- Implements:
--   - 9.1  Product images live in the `catalog-images` bucket under `{SKU}/` paths,
--          e.g. catalog-images/NV-A-001/main.jpg
--   - 9.11 Images are served through publicly readable URLs (public bucket + public
--          SELECT policy on storage.objects).
--
-- Design reference: design.md → Data Models → Supabase Storage.
--
-- Handler contract (enforced in the /api/upload route handler, NOT at the DB layer):
--   * Supported MIME types: image/jpeg, image/png, image/webp, image/avif (Req 9.5).
--   * Maximum file size: 5 MB per object (Req 9.5).
--   * Maximum 5 objects per `{SKU}/` prefix (Req 9.3, 9.4).
--   * Validation runs before any byte is written; failed/partial uploads store nothing
--     (Req 9.9). The first stored object is the primary image; the rest are gallery
--     images (Req 9.6), mirrored into products.image_url / products.gallery_images.
--   The bucket below is configured with public read; the MIME/size limits are applied
--   in application code so that error messaging (Req 9.5) stays user-facing and precise.
--
-- Idempotency: safe to re-run — the bucket is inserted with ON CONFLICT DO NOTHING and
-- the policies are dropped (IF EXISTS) before being recreated.

-- Create the public-read bucket. `public = TRUE` makes objects readable via public URLs
-- (Req 9.11). Re-running is a no-op thanks to ON CONFLICT.
INSERT INTO storage.buckets (id, name, public)
VALUES ('catalog-images', 'catalog-images', TRUE)
ON CONFLICT (id) DO NOTHING;

-- Public read access to objects in the catalog-images bucket (Req 9.11). Anyone (the
-- anon role) may read; this complements the bucket's public flag and makes the
-- read grant explicit at the policy layer.
DROP POLICY IF EXISTS "catalog_images_public_read" ON storage.objects;
CREATE POLICY "catalog_images_public_read" ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'catalog-images');

-- Writes (INSERT/UPDATE/DELETE) to storage.objects are intentionally left without anon
-- or authenticated policies: image uploads and deletions are performed by the
-- server-side service-role client (which bypasses RLS), keeping the `{SKU}/` path
-- convention, the 5-image cap, and MIME/size validation under handler control.
