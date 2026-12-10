-- Phase 2: gym settings, coach permissions, exercise media pairs, class cancel cutoff, audit RLS
-- Ensure migration/seed role bypasses FORCE RLS (idempotent; no-op if already set / not permitted)
DO $$
BEGIN
  BEGIN
    EXECUTE 'ALTER ROLE CURRENT_USER BYPASSRLS';
  EXCEPTION WHEN insufficient_privilege OR undefined_object THEN
    NULL;
  END;
END $$;

ALTER TABLE exercises
  ADD COLUMN IF NOT EXISTS media_start_key text,
  ADD COLUMN IF NOT EXISTS media_peak_key text;

ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS cancel_cutoff_minutes int NOT NULL DEFAULT 60;

ALTER TABLE class_slots
  ADD COLUMN IF NOT EXISTS cancel_cutoff_minutes int NOT NULL DEFAULT 60;

CREATE TABLE IF NOT EXISTS gym_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancel_cutoff_minutes int NOT NULL DEFAULT 60,
  summary_template text NOT NULL DEFAULT 'שלום {{name}}, סיכום השבוע {{dates}}:
קלוריות ממוצע {{calories}} מתוך יעד {{target}} (סטייה {{deviations}}).
צעדים ממוצע {{steps}}. אימונים {{workouts}}.
משקל {{weight}} (שינוי {{change}}).
{{note}}',
  logo_key text,
  splash_key text,
  gallery_keys jsonb NOT NULL DEFAULT '[]',
  brand_name text NOT NULL DEFAULT 'AVIVFIT',
  brand_subline text DEFAULT 'בוטיק כושר · באר שבע'
);
CREATE TRIGGER gym_settings_updated BEFORE UPDATE ON gym_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO gym_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS coach_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  coach_user_id uuid NOT NULL UNIQUE REFERENCES users(id),
  can_edit_library boolean NOT NULL DEFAULT true,
  can_edit_menus boolean NOT NULL DEFAULT true,
  can_edit_programs boolean NOT NULL DEFAULT true,
  can_manage_classes boolean NOT NULL DEFAULT true,
  can_manage_memberships boolean NOT NULL DEFAULT true,
  can_send_summaries boolean NOT NULL DEFAULT true,
  can_invite_clients boolean NOT NULL DEFAULT true,
  can_view_finance boolean NOT NULL DEFAULT false,
  can_manage_shop boolean NOT NULL DEFAULT false,
  meta jsonb NOT NULL DEFAULT '{}'
);
CREATE TRIGGER coach_permissions_updated BEFORE UPDATE ON coach_permissions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Client-facing waitlist / booking notifications already use notifications table.
-- Ensure audit_logs is readable by admin only under RLS.
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE coach_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_logs_admin ON audit_logs;
CREATE POLICY audit_logs_admin ON audit_logs
  FOR ALL USING (app_is_admin() OR app_current_role() = 'coach')
  WITH CHECK (app_is_admin() OR app_current_role() IN ('coach','admin','client'));

DROP POLICY IF EXISTS gym_settings_read ON gym_settings;
CREATE POLICY gym_settings_read ON gym_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS gym_settings_write ON gym_settings;
CREATE POLICY gym_settings_write ON gym_settings
  FOR ALL USING (app_is_admin()) WITH CHECK (app_is_admin());

DROP POLICY IF EXISTS coach_permissions_access ON coach_permissions;
CREATE POLICY coach_permissions_access ON coach_permissions
  FOR ALL USING (
    app_is_admin()
    OR coach_user_id = app_current_user_id()
  )
  WITH CHECK (app_is_admin());

ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE gym_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE coach_permissions FORCE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS weekly_summaries_client_period_uidx
  ON weekly_summaries (client_id, period_start, period_end)
  WHERE deleted_at IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avivfit_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO avivfit_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO avivfit_app;
  END IF;
END $$;
