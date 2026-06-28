-- Migration: 0001_products
-- Creates the `products` table for the Neon Visuals catalog.
--
-- Implements Requirements 4.1–4.8 and 4.12:
--   - 4.1  full product attribute set (all columns)
--   - 4.2  value-range CHECK constraints (monetary fields, MOQ, wow_factor, lead_time, sort_order)
--   - 4.3  UNIQUE(sku)   (duplicate SKU rejected atomically)
--   - 4.4  UNIQUE(slug)  (duplicate slug rejected atomically)
--   - 4.5/4.6 collection_code constrained to the set {A..K}
--   - 4.7/4.8 personalisation_types constrained to a subset of the allowed set
--   - 4.12 column DEFAULTs (price 0, moq 1, wow_factor 5, desk_test true, is_active true, ...)
--
-- Design reference: design.md → Data Models → `products` table.

-- gen_random_uuid() lives in the pgcrypto extension.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE products (
  id                            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku                           TEXT NOT NULL UNIQUE,
  name                          TEXT NOT NULL,
  slug                          TEXT NOT NULL UNIQUE,
  tagline                       TEXT,
  description                   TEXT,
  collection_code               CHAR(1) NOT NULL,
  collection_name               TEXT NOT NULL,
  price                         NUMERIC(12,2) NOT NULL DEFAULT 0,
  price_bulk_25                 NUMERIC(12,2),
  price_bulk_100                NUMERIC(12,2),
  personalisation_base_price    NUMERIC(12,2),
  personalisation_premium_price NUMERIC(12,2),
  materials                     TEXT,
  dimensions                    TEXT,
  weight                        TEXT,
  lead_time                     INTEGER,
  moq                           INTEGER NOT NULL DEFAULT 1,
  personalisation_types         TEXT[] NOT NULL DEFAULT '{}',
  personalisation_description   TEXT,
  image_url                     TEXT,
  gallery_images                TEXT[] NOT NULL DEFAULT '{}',
  wow_factor                    INTEGER NOT NULL DEFAULT 5,
  desk_test                     BOOLEAN NOT NULL DEFAULT TRUE,
  is_new                        BOOLEAN NOT NULL DEFAULT FALSE,
  is_bestseller                 BOOLEAN NOT NULL DEFAULT FALSE,
  is_active                     BOOLEAN NOT NULL DEFAULT TRUE,
  tags                          TEXT[] NOT NULL DEFAULT '{}',
  sort_order                    INTEGER NOT NULL DEFAULT 0,
  meta_title                    TEXT,
  meta_description              TEXT,
  created_at                    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                    TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Req 4.2: monetary fields must be within 0.00 .. 999,999,999.99 inclusive.
  CONSTRAINT chk_price          CHECK (price BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_price_bulk_25  CHECK (price_bulk_25 IS NULL OR price_bulk_25 BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_price_bulk_100 CHECK (price_bulk_100 IS NULL OR price_bulk_100 BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_pers_base      CHECK (personalisation_base_price IS NULL OR personalisation_base_price BETWEEN 0 AND 999999999.99),
  CONSTRAINT chk_pers_premium   CHECK (personalisation_premium_price IS NULL OR personalisation_premium_price BETWEEN 0 AND 999999999.99),

  -- Req 4.2: integer field ranges.
  CONSTRAINT chk_moq            CHECK (moq >= 1),
  CONSTRAINT chk_wow_factor     CHECK (wow_factor BETWEEN 1 AND 10),
  CONSTRAINT chk_lead_time      CHECK (lead_time IS NULL OR lead_time BETWEEN 0 AND 365),
  CONSTRAINT chk_sort_order     CHECK (sort_order >= 0),

  -- Req 4.5 / 4.6: collection code restricted to the 11-collection set A..K.
  CONSTRAINT chk_collection_code CHECK (collection_code IN ('A','B','C','D','E','F','G','H','I','J','K')),

  -- Req 4.7 / 4.8: every personalisation type must be in the allowed set.
  -- The <@ array containment operator asserts the column is a subset of the allowed array.
  CONSTRAINT chk_pers_types     CHECK (personalisation_types <@ ARRAY['laser_engrave','embroidery','print','deboss']::TEXT[])
);

-- Indexes for common access paths.
CREATE INDEX idx_products_collection_active ON products (collection_code, is_active);
CREATE INDEX idx_products_sort              ON products (collection_code, sort_order, sku);
CREATE INDEX idx_products_bestseller        ON products (is_bestseller) WHERE is_active;
CREATE INDEX idx_products_slug              ON products (slug);
CREATE INDEX idx_products_tags              ON products USING GIN (tags);

-- updated_at maintenance: keep updated_at current on every row update.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
