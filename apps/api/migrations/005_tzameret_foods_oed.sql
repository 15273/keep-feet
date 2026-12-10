-- Tzameret nutrition fields + Hebrew search; OED exercise metadata helpers.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE foods
  ADD COLUMN IF NOT EXISTS fiber_per_100g numeric(8,2),
  ADD COLUMN IF NOT EXISTS sugar_per_100g numeric(8,2),
  ADD COLUMN IF NOT EXISTS sodium_mg_per_100g numeric(10,2),
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS english_name text,
  ADD COLUMN IF NOT EXISTS servings jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN foods.external_id IS 'Upstream id (e.g. Tzameret smlmitzrach)';
COMMENT ON COLUMN foods.servings IS 'Common serving units [{name, grams}]';

CREATE UNIQUE INDEX IF NOT EXISTS foods_external_id_uidx
  ON foods (source, external_id)
  WHERE external_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS foods_name_trgm_idx
  ON foods USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS foods_name_prefix_idx
  ON foods (name text_pattern_ops);

ALTER TABLE exercises
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS oed_id text,
  ADD COLUMN IF NOT EXISTS media_webp_key text;

CREATE UNIQUE INDEX IF NOT EXISTS exercises_oed_id_uidx
  ON exercises (oed_id)
  WHERE oed_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS exercises_equipment_idx ON exercises (equipment);
CREATE INDEX IF NOT EXISTS exercises_muscle_group_idx ON exercises (muscle_group);
CREATE INDEX IF NOT EXISTS exercises_name_he_trgm_idx ON exercises USING gin (name_he gin_trgm_ops);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avivfit_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO avivfit_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO avivfit_app;
  END IF;
END $$;
