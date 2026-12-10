-- AVIVFIT phase-1 schema (spec §6). Soft-delete via deleted_at where sensitive.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  name text NOT NULL,
  phone text,
  email citext NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('client','coach','admin')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','inactive','deleted'))
);
CREATE TRIGGER users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  user_id uuid NOT NULL UNIQUE REFERENCES users(id),
  coach_id uuid REFERENCES users(id),
  age int,
  height_cm numeric(5,1),
  target_kcal int,
  target_protein numeric(6,1),
  target_carbs numeric(6,1),
  target_fat numeric(6,1),
  client_type text NOT NULL DEFAULT 'gym' CHECK (client_type IN ('gym','online')),
  notes text DEFAULT '',
  frozen boolean NOT NULL DEFAULT false,
  onboarding_completed_at timestamptz
);
CREATE TRIGGER clients_updated BEFORE UPDATE ON clients FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX clients_coach_id_idx ON clients(coach_id);

CREATE TABLE health_declarations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  answers jsonb NOT NULL DEFAULT '{}',
  signed_at timestamptz NOT NULL DEFAULT now(),
  text_version text NOT NULL,
  declaration_text text NOT NULL,
  signature_data text NOT NULL,
  consent_medical boolean NOT NULL DEFAULT false,
  consent_terms boolean NOT NULL DEFAULT false
);
CREATE TRIGGER health_declarations_updated BEFORE UPDATE ON health_declarations FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  code text NOT NULL UNIQUE,
  token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','opened','accepted','expired')),
  invited_by uuid REFERENCES users(id)
);
CREATE TRIGGER invites_updated BEFORE UPDATE ON invites FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE auth_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  email citext NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  attempts int NOT NULL DEFAULT 0
);
CREATE INDEX auth_otps_email_idx ON auth_otps(email);

CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL REFERENCES users(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE TRIGGER auth_sessions_updated BEFORE UPDATE ON auth_sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  code text UNIQUE,
  name text NOT NULL,
  price_ils numeric(10,2) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('period','punch')),
  months int,
  entries int,
  valid_days int,
  limit_per_day int DEFAULT 1,
  limit_per_week int DEFAULT 0,
  limit_per_month int DEFAULT 0,
  limit_total int,
  image_key text,
  active boolean NOT NULL DEFAULT true
);
CREATE TRIGGER plans_updated BEFORE UPDATE ON plans FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  plan_id uuid NOT NULL REFERENCES plans(id),
  starts_at date NOT NULL,
  ends_at date,
  entries_left int,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','cancelled','frozen'))
);
CREATE TRIGGER memberships_updated BEFORE UPDATE ON memberships FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX memberships_client_id_idx ON memberships(client_id);

CREATE TABLE class_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  dow int NOT NULL CHECK (dow BETWEEN 0 AND 6),
  starts_at time NOT NULL,
  class_type text NOT NULL,
  coach_name text NOT NULL,
  capacity int NOT NULL DEFAULT 12 CHECK (capacity > 0 AND capacity <= 12),
  active boolean NOT NULL DEFAULT true
);
CREATE TRIGGER class_slots_updated BEFORE UPDATE ON class_slots FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  slot_id uuid REFERENCES class_slots(id),
  class_date date NOT NULL,
  starts_at time NOT NULL,
  class_type text NOT NULL,
  coach_user_id uuid REFERENCES users(id),
  coach_name text NOT NULL,
  capacity int NOT NULL DEFAULT 12,
  cancelled boolean NOT NULL DEFAULT false,
  UNIQUE (class_date, starts_at, coach_name)
);
CREATE TRIGGER classes_updated BEFORE UPDATE ON classes FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  class_id uuid NOT NULL REFERENCES classes(id),
  client_id uuid NOT NULL REFERENCES clients(id),
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','waitlist','cancelled','attended','no_show')),
  cancelled_at timestamptz,
  attendance boolean,
  UNIQUE (class_id, client_id)
);
CREATE TRIGGER bookings_updated BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  code text UNIQUE,
  name_he text NOT NULL,
  name_en text,
  muscle_group text NOT NULL,
  equipment text,
  instructions jsonb NOT NULL DEFAULT '[]',
  media_key text,
  anim_key text,
  default_sets int DEFAULT 3,
  default_reps text DEFAULT '10',
  default_rest_sec int DEFAULT 60,
  default_weight numeric(6,1),
  bodyweight boolean NOT NULL DEFAULT false,
  source text,
  credit text,
  active boolean NOT NULL DEFAULT true
);
CREATE TRIGGER exercises_updated BEFORE UPDATE ON exercises FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE exercise_alternatives (
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  alternative_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  PRIMARY KEY (exercise_id, alternative_id),
  CHECK (exercise_id <> alternative_id)
);

CREATE TABLE workout_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  code text UNIQUE,
  name text NOT NULL,
  created_by uuid REFERENCES users(id)
);
CREATE TRIGGER workout_templates_updated BEFORE UPDATE ON workout_templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE workout_template_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  sort_order int NOT NULL DEFAULT 0,
  sets int NOT NULL DEFAULT 3,
  reps text NOT NULL DEFAULT '10',
  rest_sec int NOT NULL DEFAULT 60
);

CREATE TABLE programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  template_id uuid REFERENCES workout_templates(id),
  name text NOT NULL,
  day_label text,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','active','done')),
  started_at timestamptz,
  completed_at timestamptz
);
CREATE TRIGGER programs_updated BEFORE UPDATE ON programs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX programs_client_id_idx ON programs(client_id);

CREATE TABLE program_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  sort_order int NOT NULL DEFAULT 0,
  sets int NOT NULL DEFAULT 3,
  reps text NOT NULL DEFAULT '10',
  rest_sec int NOT NULL DEFAULT 60,
  prescribed_weight numeric(6,1)
);

CREATE TABLE workout_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  program_id uuid REFERENCES programs(id),
  logged_on date NOT NULL DEFAULT CURRENT_DATE,
  started_at timestamptz,
  finished_at timestamptz,
  notes text,
  total_sets int,
  total_volume numeric(12,1)
);
CREATE TRIGGER workout_logs_updated BEFORE UPDATE ON workout_logs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX workout_logs_client_id_idx ON workout_logs(client_id);

CREATE TABLE workout_log_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_log_id uuid NOT NULL REFERENCES workout_logs(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  planned_exercise_id uuid REFERENCES exercises(id),
  swapped boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE workout_log_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_log_exercise_id uuid NOT NULL REFERENCES workout_log_exercises(id) ON DELETE CASCADE,
  set_index int NOT NULL,
  weight numeric(6,1),
  reps int,
  done boolean NOT NULL DEFAULT false,
  completed_at timestamptz
);

CREATE TABLE foods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  name text NOT NULL,
  kcal_per_100g numeric(8,2) NOT NULL,
  protein_per_100g numeric(8,2) NOT NULL DEFAULT 0,
  carbs_per_100g numeric(8,2) NOT NULL DEFAULT 0,
  fat_per_100g numeric(8,2) NOT NULL DEFAULT 0,
  unit_name text DEFAULT 'גרם',
  unit_grams numeric(8,2) DEFAULT 1,
  source text,
  owner_type text NOT NULL DEFAULT 'central' CHECK (owner_type IN ('central','client','coach')),
  owner_client_id uuid REFERENCES clients(id),
  owner_user_id uuid REFERENCES users(id)
);
CREATE TRIGGER foods_updated BEFORE UPDATE ON foods FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX foods_name_idx ON foods USING gin (to_tsvector('simple', name));

CREATE TABLE menus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  name text NOT NULL DEFAULT 'תפריט יומי',
  active boolean NOT NULL DEFAULT true
);
CREATE TRIGGER menus_updated BEFORE UPDATE ON menus FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  menu_id uuid NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
  name text NOT NULL,
  meal_time time,
  sort_order int NOT NULL DEFAULT 0
);
CREATE TRIGGER meals_updated BEFORE UPDATE ON meals FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  food_id uuid REFERENCES foods(id),
  name text NOT NULL,
  qty_g numeric(8,2) NOT NULL,
  kcal numeric(8,2) NOT NULL,
  protein numeric(8,2) NOT NULL DEFAULT 0,
  carbs numeric(8,2) NOT NULL DEFAULT 0,
  fat numeric(8,2) NOT NULL DEFAULT 0,
  sort_order int NOT NULL DEFAULT 0
);
CREATE TRIGGER menu_items_updated BEFORE UPDATE ON menu_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE menu_item_alternatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id uuid NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  food_id uuid REFERENCES foods(id),
  name text NOT NULL,
  qty_g numeric(8,2) NOT NULL,
  kcal numeric(8,2) NOT NULL,
  protein numeric(8,2) NOT NULL DEFAULT 0,
  carbs numeric(8,2) NOT NULL DEFAULT 0,
  fat numeric(8,2) NOT NULL DEFAULT 0,
  sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE food_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  logged_on date NOT NULL DEFAULT CURRENT_DATE,
  meal_name text,
  menu_item_id uuid REFERENCES menu_items(id),
  food_id uuid REFERENCES foods(id),
  name text NOT NULL,
  qty_g numeric(8,2) NOT NULL,
  kcal numeric(8,2) NOT NULL,
  protein numeric(8,2) NOT NULL DEFAULT 0,
  carbs numeric(8,2) NOT NULL DEFAULT 0,
  fat numeric(8,2) NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('menu','manual','text','photo')),
  eaten boolean NOT NULL DEFAULT true
);
CREATE TRIGGER food_logs_updated BEFORE UPDATE ON food_logs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX food_logs_client_day_idx ON food_logs(client_id, logged_on);

CREATE TABLE measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  logged_on date NOT NULL DEFAULT CURRENT_DATE,
  mtype text NOT NULL CHECK (mtype IN ('weight','girth','steps','water')),
  area text,
  value numeric(10,2) NOT NULL,
  unit text NOT NULL,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','watch','import'))
);
CREATE TRIGGER measurements_updated BEFORE UPDATE ON measurements FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX measurements_client_idx ON measurements(client_id, mtype, logged_on);

CREATE TABLE progress_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  taken_on date NOT NULL DEFAULT CURRENT_DATE,
  angle text NOT NULL DEFAULT 'front' CHECK (angle IN ('front','side','back','other')),
  storage_key text NOT NULL,
  content_type text,
  bytes int
);
CREATE TRIGGER progress_photos_updated BEFORE UPDATE ON progress_photos FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  recipient_user_id uuid NOT NULL REFERENCES users(id),
  client_id uuid REFERENCES clients(id),
  ntype text NOT NULL,
  title text,
  body text NOT NULL,
  read_at timestamptz,
  link_entity_type text,
  link_entity_id uuid
);
CREATE TRIGGER notifications_updated BEFORE UPDATE ON notifications FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX notifications_recipient_idx ON notifications(recipient_user_id, created_at DESC);

CREATE TABLE weekly_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  period_start date NOT NULL,
  period_end date NOT NULL,
  computed jsonb NOT NULL DEFAULT '{}',
  image_key text,
  send_text text,
  channel text,
  send_status text DEFAULT 'draft'
);
CREATE TRIGGER weekly_summaries_updated BEFORE UPDATE ON weekly_summaries FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  code text UNIQUE,
  name text NOT NULL,
  description text,
  price_ils numeric(10,2) NOT NULL,
  stock int NOT NULL DEFAULT 0,
  image_key text,
  active boolean NOT NULL DEFAULT true
);
CREATE TRIGGER products_updated BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL REFERENCES clients(id),
  amount_ils numeric(10,2) NOT NULL,
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','paid','cancelled','refunded')),
  notes text
);
CREATE TRIGGER orders_updated BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id),
  plan_id uuid REFERENCES plans(id),
  name text NOT NULL,
  qty int NOT NULL DEFAULT 1,
  unit_price_ils numeric(10,2) NOT NULL
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  order_id uuid NOT NULL REFERENCES orders(id),
  amount_ils numeric(10,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  processor text,
  processor_id text,
  invoice_ref text
);
CREATE TRIGGER payments_updated BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid REFERENCES users(id),
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  meta jsonb NOT NULL DEFAULT '{}'
);

-- schema_migrations is created by the migrator before applying files
