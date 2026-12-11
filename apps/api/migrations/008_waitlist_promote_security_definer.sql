-- Waitlist promotion must see peer bookings/memberships under client RLS.
-- Cancelling client cannot SELECT another client's waitlist row via RLS.

CREATE OR REPLACE FUNCTION promote_next_waitlist(p_class_id uuid)
RETURNS TABLE (
  booking_id uuid,
  client_id uuid,
  user_id uuid,
  class_date date,
  starts_at time
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_capacity int;
  v_confirmed int;
  v_booking_id uuid;
  v_client_id uuid;
  v_user_id uuid;
  v_class_date date;
  v_starts_at time;
  v_mem_id uuid;
  v_plan_kind text;
  v_entries int;
  r RECORD;
BEGIN
  SELECT capacity INTO v_capacity
  FROM classes
  WHERE id = p_class_id AND deleted_at IS NULL;
  IF v_capacity IS NULL THEN
    RETURN;
  END IF;

  SELECT COUNT(*)::int INTO v_confirmed
  FROM bookings
  WHERE class_id = p_class_id AND status = 'confirmed' AND deleted_at IS NULL;
  IF v_confirmed >= v_capacity THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT b.id AS bid, b.client_id AS cid, u.id AS uid, cl.class_date AS cdate, cl.starts_at AS st
    FROM bookings b
    JOIN clients c2 ON c2.id = b.client_id
    JOIN users u ON u.id = c2.user_id
    JOIN classes cl ON cl.id = b.class_id
    WHERE b.class_id = p_class_id
      AND b.status = 'waitlist'
      AND b.deleted_at IS NULL
    ORDER BY b.created_at ASC
  LOOP
    -- Skip frozen / expired / no-entry punch memberships
    SELECT m.id, p.kind, m.entries_left
      INTO v_mem_id, v_plan_kind, v_entries
    FROM memberships m
    JOIN plans p ON p.id = m.plan_id
    WHERE m.client_id = r.cid
      AND m.deleted_at IS NULL
    ORDER BY m.created_at DESC
    LIMIT 1;

    IF v_mem_id IS NULL THEN
      CONTINUE;
    END IF;
    IF EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.id = v_mem_id AND (m.status IN ('expired','cancelled','frozen')
        OR (m.ends_at IS NOT NULL AND m.ends_at < CURRENT_DATE AND m.status <> 'frozen'))
    ) THEN
      CONTINUE;
    END IF;
    IF v_plan_kind = 'punch' AND (v_entries IS NULL OR v_entries <= 0) THEN
      CONTINUE;
    END IF;

    UPDATE bookings
    SET status = 'confirmed', updated_at = now()
    WHERE id = r.bid AND status = 'waitlist'
    RETURNING id INTO v_booking_id;

    IF v_booking_id IS NULL THEN
      CONTINUE;
    END IF;

    IF v_plan_kind = 'punch' AND v_entries IS NOT NULL THEN
      UPDATE memberships
      SET entries_left = GREATEST(entries_left - 1, 0)
      WHERE id = v_mem_id AND entries_left IS NOT NULL AND entries_left > 0;
    END IF;

    booking_id := r.bid;
    client_id := r.cid;
    user_id := r.uid;
    class_date := r.cdate;
    starts_at := r.st;
    RETURN NEXT;
    RETURN;
  END LOOP;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avivfit_app') THEN
    GRANT EXECUTE ON FUNCTION promote_next_waitlist(uuid) TO avivfit_app;
  END IF;
END $$;
