-- AVIVFIT v1.0 handoff gaps (Dec 2026): prefs, tags, folders, payment links,
-- weekly-summary knobs, 8h cancel default, freeze tracking, ICS token, RLS.

-- —— Cancel window: default 8 hours (480 minutes) ——
ALTER TABLE gym_settings
  ALTER COLUMN cancel_cutoff_minutes SET DEFAULT 480;
UPDATE gym_settings SET cancel_cutoff_minutes = 480 WHERE cancel_cutoff_minutes = 60;

ALTER TABLE classes
  ALTER COLUMN cancel_cutoff_minutes SET DEFAULT 480;
UPDATE classes SET cancel_cutoff_minutes = 480 WHERE cancel_cutoff_minutes = 60;

ALTER TABLE class_slots
  ALTER COLUMN cancel_cutoff_minutes SET DEFAULT 480;
UPDATE class_slots SET cancel_cutoff_minutes = 480 WHERE cancel_cutoff_minutes = 60;

-- —— Gym / business settings ——
ALTER TABLE gym_settings
  ADD COLUMN IF NOT EXISTS min_logged_days int NOT NULL DEFAULT 4
    CHECK (min_logged_days >= 1 AND min_logged_days <= 7),
  ADD COLUMN IF NOT EXISTS steps_target int NOT NULL DEFAULT 10000
    CHECK (steps_target > 0),
  ADD COLUMN IF NOT EXISTS summary_schedule text NOT NULL DEFAULT 'friday_afternoon',
  ADD COLUMN IF NOT EXISTS prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS brand_colors jsonb NOT NULL DEFAULT '{"accent":"#3AAE9B","bg":"#121417","surface":"#1C1F23"}'::jsonb,
  ADD COLUMN IF NOT EXISTS push_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ics_token text,
  ADD COLUMN IF NOT EXISTS summary_pilot_only boolean NOT NULL DEFAULT true;

UPDATE gym_settings SET prefs = COALESCE(prefs, '{}'::jsonb) || jsonb_build_object(
  'nutrition_targets', true,
  'portion_split', true,
  'hide_meal_times', false,
  'hide_workout_days', false,
  'clients_choose_workout', false,
  'self_body_fat', true,
  'screenshot_protection', false
) WHERE prefs = '{}'::jsonb OR prefs IS NULL;

UPDATE gym_settings
SET ics_token = md5(random()::text || clock_timestamp()::text) || md5(random()::text)
WHERE ics_token IS NULL;

-- —— Clients: tags, summary opt-in, birthdays, notification prefs ——
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS weekly_summary_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS notification_prefs jsonb NOT NULL DEFAULT '{
    "meal_reminder": true,
    "workout_reminder": true,
    "class_reminder": true,
    "waitlist_opened": true,
    "membership_expiring": true,
    "weekly_summary": true
  }'::jsonb,
  ADD COLUMN IF NOT EXISTS water_target_l numeric(4,1) DEFAULT 2.5,
  ADD COLUMN IF NOT EXISTS steps_target int;

CREATE INDEX IF NOT EXISTS clients_tags_gin_idx ON clients USING gin (tags)
  WHERE deleted_at IS NULL;

-- WhatsApp weekly-summary consent at onboarding
ALTER TABLE health_declarations
  ADD COLUMN IF NOT EXISTS consent_whatsapp_summary boolean NOT NULL DEFAULT false;

-- Optional password auth alongside OTP
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash text;

-- —— Plans / products: configurable payment link URLs ——
ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS payment_link_url text;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS payment_link_url text;

-- —— Library folders (workout plans + menu templates) ——
CREATE TABLE IF NOT EXISTS library_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  kind text NOT NULL CHECK (kind IN ('workout', 'menu')),
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id)
);
CREATE TRIGGER library_folders_updated
  BEFORE UPDATE ON library_folders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX IF NOT EXISTS library_folders_kind_idx
  ON library_folders (kind)
  WHERE deleted_at IS NULL;

ALTER TABLE workout_templates
  ADD COLUMN IF NOT EXISTS folder_id uuid REFERENCES library_folders(id);

ALTER TABLE menus
  ADD COLUMN IF NOT EXISTS folder_id uuid REFERENCES library_folders(id),
  ADD COLUMN IF NOT EXISTS is_template boolean NOT NULL DEFAULT false;

-- —— Membership freeze tracking (expiry shifts forward on unfreeze) ——
ALTER TABLE memberships
  ADD COLUMN IF NOT EXISTS frozen_at timestamptz,
  ADD COLUMN IF NOT EXISTS freeze_days_accumulated int NOT NULL DEFAULT 0;

-- —— Weekly summaries: multi-chart assets + delivery history ——
ALTER TABLE weekly_summaries
  ADD COLUMN IF NOT EXISTS chart_images jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS pdf_key text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_partial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS logged_days int;

CREATE TABLE IF NOT EXISTS weekly_summary_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  weekly_summary_id uuid NOT NULL REFERENCES weekly_summaries(id),
  client_id uuid NOT NULL REFERENCES clients(id),
  channel text NOT NULL DEFAULT 'wa.me',
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'opened', 'sent', 'skipped', 'failed')),
  wa_url text,
  note text DEFAULT '',
  actor_user_id uuid REFERENCES users(id)
);
CREATE TRIGGER weekly_summary_sends_updated
  BEFORE UPDATE ON weekly_summary_sends
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX IF NOT EXISTS weekly_summary_sends_client_idx
  ON weekly_summary_sends (client_id, created_at DESC)
  WHERE deleted_at IS NULL;

-- —— Billing charges helper view columns already on payments/orders ——
-- Soft debts: unpaid orders tracked via orders.status

-- —— RLS for new tables ——
ALTER TABLE library_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE library_folders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS library_folders_access ON library_folders;
CREATE POLICY library_folders_access ON library_folders
  FOR ALL USING (
    app_is_admin()
    OR app_current_role() = 'coach'
  )
  WITH CHECK (
    app_is_admin()
    OR app_current_role() = 'coach'
  );

ALTER TABLE weekly_summary_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_summary_sends FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS weekly_summary_sends_access ON weekly_summary_sends;
CREATE POLICY weekly_summary_sends_access ON weekly_summary_sends
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

-- Capacity / waitlist counts must see all bookings (RLS would hide peer rows).
CREATE OR REPLACE FUNCTION class_confirmed_count(p_class_id uuid)
RETURNS int
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::int
  FROM bookings
  WHERE class_id = p_class_id
    AND status = 'confirmed'
    AND deleted_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION class_capacity(p_class_id uuid)
RETURNS int
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT capacity FROM classes WHERE id = p_class_id AND deleted_at IS NULL;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avivfit_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO avivfit_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO avivfit_app;
    GRANT EXECUTE ON FUNCTION class_confirmed_count(uuid) TO avivfit_app;
    GRANT EXECUTE ON FUNCTION class_capacity(uuid) TO avivfit_app;
  END IF;
END $$;
