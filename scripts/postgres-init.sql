-- Extra roles/databases for local + CI tests
CREATE DATABASE avivfit_test;
GRANT ALL PRIVILEGES ON DATABASE avivfit_test TO avivfit;

-- App DB role used by the API with RLS enforced (same password as owner for local simplicity;
-- production should use a non-superuser role without BYPASSRLS).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'avivfit_app') THEN
    CREATE ROLE avivfit_app LOGIN PASSWORD 'avivfit_app_password';
  END IF;
END $$;

GRANT CONNECT ON DATABASE avivfit TO avivfit_app;
GRANT CONNECT ON DATABASE avivfit_test TO avivfit_app;
