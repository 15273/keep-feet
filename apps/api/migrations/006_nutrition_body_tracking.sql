-- Nutrition macros (fiber/sugar/sodium on logs), body-fat on weigh-ins,
-- expanded girth labels via app constants, tracking reminders + RLS.

ALTER TABLE food_logs
  ADD COLUMN IF NOT EXISTS fiber numeric(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sugar numeric(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sodium_mg numeric(10,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN food_logs.fiber IS 'Computed fiber grams for logged qty';
COMMENT ON COLUMN food_logs.sugar IS 'Computed sugar grams for logged qty';
COMMENT ON COLUMN food_logs.sodium_mg IS 'Computed sodium mg for logged qty';

ALTER TABLE measurements
  ADD COLUMN IF NOT EXISTS body_fat_pct numeric(5,2);

COMMENT ON COLUMN measurements.body_fat_pct IS 'Optional body-fat % on weigh-in rows (mtype=weight)';

-- Soft-delete friendly reminders for weigh-in / nutrition logging.
CREATE TABLE IF NOT EXISTS tracking_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  kind text NOT NULL CHECK (kind IN ('weigh_in', 'nutrition', 'girth')),
  cadence text NOT NULL DEFAULT 'weekly'
    CHECK (cadence IN ('daily', 'weekly', 'biweekly', 'monthly')),
  weekday int CHECK (weekday IS NULL OR (weekday >= 0 AND weekday <= 6)),
  hour_local int NOT NULL DEFAULT 9 CHECK (hour_local >= 0 AND hour_local <= 23),
  enabled boolean NOT NULL DEFAULT true,
  next_run_at timestamptz,
  last_sent_at timestamptz,
  created_by uuid REFERENCES users(id),
  note text DEFAULT ''
);
CREATE TRIGGER tracking_reminders_updated
  BEFORE UPDATE ON tracking_reminders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX IF NOT EXISTS tracking_reminders_due_idx
  ON tracking_reminders (next_run_at)
  WHERE enabled AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS tracking_reminders_client_idx
  ON tracking_reminders (client_id)
  WHERE deleted_at IS NULL;

ALTER TABLE tracking_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE tracking_reminders FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tracking_reminders_access ON tracking_reminders;
CREATE POLICY tracking_reminders_access ON tracking_reminders
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avivfit_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO avivfit_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO avivfit_app;
  END IF;
END $$;
