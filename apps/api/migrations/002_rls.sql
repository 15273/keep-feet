-- Row Level Security. API sets:
--   SET LOCAL app.user_id = '<uuid>';
--   SET LOCAL app.role = 'client'|'coach'|'admin';
-- Admin bypasses via role check in policies.

CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid AS $$
DECLARE
  v text := current_setting('app.user_id', true);
BEGIN
  IF v IS NULL OR v = '' THEN
    RETURN NULL;
  END IF;
  RETURN v::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_current_role() RETURNS text AS $$
  SELECT coalesce(nullif(current_setting('app.role', true), ''), 'anon');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_is_admin() RETURNS boolean AS $$
  SELECT app_current_role() = 'admin';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_is_coach() RETURNS boolean AS $$
  SELECT app_current_role() IN ('coach','admin');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_client_id() RETURNS uuid AS $$
  SELECT c.id FROM clients c WHERE c.user_id = app_current_user_id() AND c.deleted_at IS NULL LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_coach_owns_client(cid uuid) RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM clients c
    WHERE c.id = cid
      AND c.deleted_at IS NULL
      AND (app_is_admin() OR c.coach_id = app_current_user_id())
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_can_access_client(cid uuid) RETURNS boolean AS $$
  SELECT
    app_is_admin()
    OR cid = app_client_id()
    OR (app_current_role() = 'coach' AND app_coach_owns_client(cid));
$$ LANGUAGE sql STABLE;

-- Grant table access to app role (RLS still applies)
DO $$
DECLARE r record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avivfit_app') THEN
    GRANT USAGE ON SCHEMA public TO avivfit_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO avivfit_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO avivfit_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO avivfit_app;
  END IF;
END $$;

-- Enable RLS on tenant tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE health_declarations ENABLE ROW LEVEL SECURITY;
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE program_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_log_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_log_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_item_alternatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE progress_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE foods ENABLE ROW LEVEL SECURITY;

-- Shared libraries readable by authenticated roles
ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_alternatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_template_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_slots ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_self_or_staff ON users
  FOR ALL USING (
    app_is_admin()
    OR id = app_current_user_id()
    OR (app_current_role() = 'coach' AND EXISTS (
      SELECT 1 FROM clients c WHERE c.user_id = users.id AND c.coach_id = app_current_user_id()
    ))
  )
  WITH CHECK (app_is_admin() OR id = app_current_user_id());

CREATE POLICY clients_access ON clients
  FOR ALL USING (app_can_access_client(id) OR (app_is_admin()))
  WITH CHECK (app_is_admin() OR app_current_role() = 'coach' OR user_id = app_current_user_id());

CREATE POLICY health_decl_access ON health_declarations
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY invites_access ON invites
  FOR ALL USING (app_can_access_client(client_id) OR app_is_admin() OR app_current_role() = 'coach')
  WITH CHECK (app_is_admin() OR app_current_role() = 'coach');

CREATE POLICY memberships_access ON memberships
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY bookings_access ON bookings
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY programs_access ON programs
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY program_exercises_access ON program_exercises
  FOR ALL USING (
    EXISTS (SELECT 1 FROM programs p WHERE p.id = program_id AND app_can_access_client(p.client_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM programs p WHERE p.id = program_id AND app_can_access_client(p.client_id))
  );

CREATE POLICY workout_logs_access ON workout_logs
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY workout_log_exercises_access ON workout_log_exercises
  FOR ALL USING (
    EXISTS (SELECT 1 FROM workout_logs w WHERE w.id = workout_log_id AND app_can_access_client(w.client_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM workout_logs w WHERE w.id = workout_log_id AND app_can_access_client(w.client_id))
  );

CREATE POLICY workout_log_sets_access ON workout_log_sets
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM workout_log_exercises e
      JOIN workout_logs w ON w.id = e.workout_log_id
      WHERE e.id = workout_log_exercise_id AND app_can_access_client(w.client_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workout_log_exercises e
      JOIN workout_logs w ON w.id = e.workout_log_id
      WHERE e.id = workout_log_exercise_id AND app_can_access_client(w.client_id)
    )
  );

CREATE POLICY menus_access ON menus
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY meals_access ON meals
  FOR ALL USING (
    EXISTS (SELECT 1 FROM menus m WHERE m.id = menu_id AND app_can_access_client(m.client_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM menus m WHERE m.id = menu_id AND app_can_access_client(m.client_id))
  );

CREATE POLICY menu_items_access ON menu_items
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM meals meal
      JOIN menus m ON m.id = meal.menu_id
      WHERE meal.id = meal_id AND app_can_access_client(m.client_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM meals meal
      JOIN menus m ON m.id = meal.menu_id
      WHERE meal.id = meal_id AND app_can_access_client(m.client_id)
    )
  );

CREATE POLICY menu_item_alts_access ON menu_item_alternatives
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM menu_items mi
      JOIN meals meal ON meal.id = mi.meal_id
      JOIN menus m ON m.id = meal.menu_id
      WHERE mi.id = menu_item_id AND app_can_access_client(m.client_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM menu_items mi
      JOIN meals meal ON meal.id = mi.meal_id
      JOIN menus m ON m.id = meal.menu_id
      WHERE mi.id = menu_item_id AND app_can_access_client(m.client_id)
    )
  );

CREATE POLICY food_logs_access ON food_logs
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY measurements_access ON measurements
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY progress_photos_access ON progress_photos
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY notifications_access ON notifications
  FOR ALL USING (
    app_is_admin()
    OR recipient_user_id = app_current_user_id()
  )
  WITH CHECK (
    app_is_admin()
    OR app_current_role() IN ('coach','admin','client')
  );

CREATE POLICY weekly_summaries_access ON weekly_summaries
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY orders_access ON orders
  FOR ALL USING (app_can_access_client(client_id))
  WITH CHECK (app_can_access_client(client_id));

CREATE POLICY order_items_access ON order_items
  FOR ALL USING (
    EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND app_can_access_client(o.client_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND app_can_access_client(o.client_id))
  );

CREATE POLICY payments_access ON payments
  FOR ALL USING (
    EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND app_can_access_client(o.client_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND app_can_access_client(o.client_id))
  );

CREATE POLICY foods_read ON foods
  FOR SELECT USING (
    owner_type = 'central'
    OR app_is_admin()
    OR (owner_type = 'client' AND owner_client_id = app_client_id())
    OR (owner_type = 'client' AND app_coach_owns_client(owner_client_id))
    OR (owner_type = 'coach' AND owner_user_id = app_current_user_id())
  );

CREATE POLICY foods_write_own ON foods
  FOR ALL USING (
    app_is_admin()
    OR (owner_type = 'client' AND owner_client_id = app_client_id())
    OR (owner_type = 'coach' AND owner_user_id = app_current_user_id())
  )
  WITH CHECK (
    app_is_admin()
    OR (owner_type = 'client' AND owner_client_id = app_client_id())
    OR (owner_type = 'coach' AND owner_user_id = app_current_user_id())
    OR (owner_type = 'central' AND app_is_admin())
  );

-- Catalog tables: authenticated read; coach/admin write
CREATE POLICY exercises_read ON exercises FOR SELECT USING (app_current_user_id() IS NOT NULL OR app_is_admin());
CREATE POLICY exercises_write ON exercises FOR ALL USING (app_is_coach()) WITH CHECK (app_is_coach());

CREATE POLICY exercise_alts_read ON exercise_alternatives FOR SELECT USING (app_current_user_id() IS NOT NULL OR app_is_admin());
CREATE POLICY exercise_alts_write ON exercise_alternatives FOR ALL USING (app_is_coach()) WITH CHECK (app_is_coach());

CREATE POLICY templates_read ON workout_templates FOR SELECT USING (app_current_user_id() IS NOT NULL OR app_is_admin());
CREATE POLICY templates_write ON workout_templates FOR ALL USING (app_is_coach()) WITH CHECK (app_is_coach());

CREATE POLICY template_ex_read ON workout_template_exercises FOR SELECT USING (app_current_user_id() IS NOT NULL OR app_is_admin());
CREATE POLICY template_ex_write ON workout_template_exercises FOR ALL USING (app_is_coach()) WITH CHECK (app_is_coach());

CREATE POLICY plans_read ON plans FOR SELECT USING (true);
CREATE POLICY plans_write ON plans FOR ALL USING (app_is_admin()) WITH CHECK (app_is_admin());

CREATE POLICY products_read ON products FOR SELECT USING (true);
CREATE POLICY products_write ON products FOR ALL USING (app_is_admin()) WITH CHECK (app_is_admin());

CREATE POLICY classes_read ON classes FOR SELECT USING (app_current_user_id() IS NOT NULL OR app_is_admin());
CREATE POLICY classes_write ON classes FOR ALL USING (app_is_coach()) WITH CHECK (app_is_coach());

CREATE POLICY class_slots_read ON class_slots FOR SELECT USING (true);
CREATE POLICY class_slots_write ON class_slots FOR ALL USING (app_is_coach()) WITH CHECK (app_is_coach());

-- Force RLS even for table owner when using the app role; migrations run as owner.
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE clients FORCE ROW LEVEL SECURITY;
ALTER TABLE health_declarations FORCE ROW LEVEL SECURITY;
ALTER TABLE invites FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE bookings FORCE ROW LEVEL SECURITY;
ALTER TABLE programs FORCE ROW LEVEL SECURITY;
ALTER TABLE program_exercises FORCE ROW LEVEL SECURITY;
ALTER TABLE workout_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE workout_log_exercises FORCE ROW LEVEL SECURITY;
ALTER TABLE workout_log_sets FORCE ROW LEVEL SECURITY;
ALTER TABLE menus FORCE ROW LEVEL SECURITY;
ALTER TABLE meals FORCE ROW LEVEL SECURITY;
ALTER TABLE menu_items FORCE ROW LEVEL SECURITY;
ALTER TABLE menu_item_alternatives FORCE ROW LEVEL SECURITY;
ALTER TABLE food_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE measurements FORCE ROW LEVEL SECURITY;
ALTER TABLE progress_photos FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE weekly_summaries FORCE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
ALTER TABLE order_items FORCE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
ALTER TABLE foods FORCE ROW LEVEL SECURITY;
