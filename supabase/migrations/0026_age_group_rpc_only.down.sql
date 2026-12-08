-- AYRA Trading — Rollback of 0026: back to the Production Baseline of 2026-12-07 (0001 behaviour).
-- Data loss: none of a person's own. Audit rows of real changes (source set_age_group / direct) stay — the 0001 function
-- reads the same 'age_group_changed' rows; only the migration's own anchors (source 0026_baseline) are removed.
-- After this, signed-in people can again change age_group directly (the F1 hole is open again).
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DROP TRIGGER IF EXISTS tr_profiles_age_group_audit ON public.profiles;
DROP FUNCTION IF EXISTS public.profiles_age_group_audit();
DROP TRIGGER IF EXISTS tr_profiles_age_group_guard ON public.profiles;
DROP FUNCTION IF EXISTS public.profiles_age_group_guard();
DROP INDEX IF EXISTS public.audit_log_user_event_created_idx;
DELETE FROM public.audit_log WHERE event = 'age_group_changed' AND meta ->> 'source' = '0026_baseline';

-- the 0001 function, unchanged
CREATE OR REPLACE FUNCTION public.set_age_group(new_group TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_uid UUID;
  v_last_change TIMESTAMPTZ;
  c_cooldown_hours CONSTANT INT := 24; -- Placeholder cooldown from lib/game-config.ts
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF new_group NOT IN ('16-17', '18-24', '25-34', '35+') THEN
    RAISE EXCEPTION 'Invalid age group';
  END IF;

  -- Transitioning to 18+ requires checking the cooldown
  IF new_group IN ('18-24', '25-34', '35+') THEN
    SELECT created_at INTO v_last_change
    FROM public.audit_log
    WHERE user_id = v_uid AND event = 'age_group_changed'
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_last_change IS NOT NULL AND v_last_change > (now() - (c_cooldown_hours || ' hours')::INTERVAL) THEN
      RAISE EXCEPTION 'Age group change cooldown in effect. Please wait before changing again.';
    END IF;
  END IF;

  UPDATE public.profiles
  SET age_group = new_group
  WHERE id = v_uid;

  INSERT INTO public.audit_log (user_id, event, meta)
  VALUES (v_uid, 'age_group_changed', jsonb_build_object('new_age_group', new_group));

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- the Baseline rights: the column grant of 0001 and EXECUTE for everyone (PUBLIC, as before 0026)
GRANT UPDATE (age_group) ON public.profiles TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_age_group(TEXT) TO PUBLIC, anon, authenticated;

COMMIT;
