CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  skin_type TEXT CHECK (skin_type IN ('dry','oily','combination','normal','sensitive','other')),
  skin_type_other TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  ingredients_raw TEXT NOT NULL,
  opened_on DATE,
  pao_months INTEGER CHECK (pao_months > 0),
  product_type TEXT CHECK (product_type IN ('cleanser', 'toner', 'essence', 'serum', 'treatment', 'eye-cream', 'moisturiser', 'oil', 'sunscreen', 'mask', 'patch', 'other')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE routines (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL CHECK (period IN ('am','pm')),
  UNIQUE (user_id, period)
);

CREATE TABLE routine_items (
  routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  -- Days of the week this product is used in this routine: bit 0 = Monday ... bit 6 = Sunday. 127 = every day.
  days SMALLINT NOT NULL DEFAULT 127 CHECK (days BETWEEN 1 AND 127),
  PRIMARY KEY (routine_id, product_id)
);

CREATE INDEX products_user_id_idx ON products(user_id);

CREATE TABLE "session" (
  "sid" VARCHAR NOT NULL PRIMARY KEY,
  "sess" JSON NOT NULL,
  "expire" TIMESTAMP(6) NOT NULL
);

CREATE INDEX "IDX_session_expire" ON "session" ("expire");

-- Applied after the first version (record every ALTER here; Neon dev first, then production). Safe to run twice.
-- 2026-11-29 (PR E):
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_type TEXT CHECK (product_type IN ('cleanser', 'toner', 'essence', 'serum', 'treatment', 'eye-cream', 'moisturiser', 'oil', 'sunscreen', 'mask', 'patch', 'other'));
-- 2026-11-30 (Weekly schedule G1):
ALTER TABLE routine_items ADD COLUMN IF NOT EXISTS days SMALLINT NOT NULL DEFAULT 127 CHECK (days BETWEEN 1 AND 127);
-- 2026-12-01 (Patch type): the CHECK on products.product_type now includes 'patch'. Neon dev first, then production.
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_product_type_check;
ALTER TABLE products ADD CONSTRAINT products_product_type_check CHECK (product_type IN ('cleanser', 'toner', 'essence', 'serum', 'treatment', 'eye-cream', 'moisturiser', 'oil', 'sunscreen', 'mask', 'patch', 'other'));
-- 2026-12-02 (PAO, Opened On): opened_on and pao_months already exist; this adds an upper limit. Neon dev first, then production.
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_pao_months_max;
ALTER TABLE products ADD CONSTRAINT products_pao_months_max CHECK (pao_months IS NULL OR pao_months <= 60);
