-- AYRA Trading — Migration 0026 (Identity F1): the age group changes only through public.set_age_group().
-- Requires (supabase/PRODUCTION.md): 0001_init, 0002_profile_defaults. Written against the Production Baseline of
-- 2026-12-07; independent of 0014–0024 and of review/0014_ons, review/0025. Safe to run more than once.
-- Manual application only, after owner approval. Changes rights, one function and one trigger; no row is changed.
--
-- Before: `authenticated` could UPDATE profiles.age_group directly (0001 column grant), so the 16–17 mode and the
-- 24-hour rule of set_age_group() could be skipped. After:
--   * nobody but the server function changes age_group (column right revoked + a guard trigger for API roles);
--   * set_age_group(new_group) — the caller's own row only, under a row lock (two calls at once are serialised):
--       - the same value: nothing happens (no audit row);
--       - the first choice (NULL -> value): at once;
--       - into 16-17 from any group: at once;
--       - every other change (out of 16-17, or between adult groups): 24 hours after the previous change;
--       - every change writes audit_log 'age_group_changed' {old_age_group, new_age_group, source};
--   * errors are stable codes the app maps to its dictionary: age_group_not_authenticated, age_group_invalid,
--     age_group_profile_missing, age_group_cooldown;
--   * anon and PUBLIC lose EXECUTE (only signed-in people choose their own age group).
-- minor_mode is still derived from age_group by tr_profiles_minor_mode (0001/0002).

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Preconditions: stop if Production is not in the expected state (nothing is created or replaced blindly).
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.audit_log') IS NULL THEN
    RAISE EXCEPTION 'f1_precondition: public.profiles / public.audit_log missing (0001 not applied)';
  END IF;
  IF to_regprocedure('public.set_age_group(text)') IS NULL THEN
    RAISE EXCEPTION 'f1_precondition: public.set_age_group(text) missing (0001 not applied)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.profiles'::regclass AND tgname = 'tr_profiles_minor_mode'
                 AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'f1_precondition: tr_profiles_minor_mode missing (minor_mode would not follow age_group)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'audit_log'
                 AND column_name = 'meta') THEN
    RAISE EXCEPTION 'f1_precondition: audit_log.meta missing';
  END IF;
END $$;

-- The 24-hour check reads the person's last change; an index keeps it cheap as audit_log grows.
CREATE INDEX IF NOT EXISTS audit_log_user_event_created_idx ON public.audit_log (user_id, event, created_at DESC);

CREATE OR REPLACE FUNCTION public.set_age_group(new_group TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_old TEXT;
  v_updated_at TIMESTAMPTZ;
  v_last TIMESTAMPTZ;
  c_cooldown CONSTANT INTERVAL := INTERVAL '24 hours'; -- owner decision 2026-12-08 (Identity F1)
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'age_group_not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF new_group IS NULL OR new_group NOT IN ('16-17', '18-24', '25-34', '35+') THEN
    RAISE EXCEPTION 'age_group_invalid' USING ERRCODE = '22023';
  END IF;

  -- the row lock: a second call of the same person waits here and then sees this change and its audit row
  SELECT age_group, updated_at INTO v_old, v_updated_at FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'age_group_profile_missing' USING ERRCODE = 'P0002';
  END IF;
  IF v_old IS NOT DISTINCT FROM new_group THEN
    RETURN TRUE;
  END IF;

  IF v_old IS NOT NULL AND new_group <> '16-17' THEN
    SELECT max(created_at) INTO v_last FROM public.audit_log WHERE user_id = v_uid AND event = 'age_group_changed';
    -- a group set before 0026 without an audit row: its time is unknown, the last profile change stands in for it
    v_last := COALESCE(v_last, v_updated_at);
    IF v_last IS NOT NULL AND v_last > now() - c_cooldown THEN
      RAISE EXCEPTION 'age_group_cooldown' USING ERRCODE = 'P0001',
        DETAIL = 'next change allowed after ' || (v_last + c_cooldown)::text;
    END IF;
  END IF;

  UPDATE public.profiles SET age_group = new_group WHERE id = v_uid;
  INSERT INTO public.audit_log (user_id, event, meta)
  VALUES (v_uid, 'age_group_changed',
          jsonb_build_object('old_age_group', v_old, 'new_age_group', new_group, 'source', 'set_age_group'));
  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Defence in depth: even if a later grant gave an API role UPDATE on profiles again, age_group would not move.
-- current_user is the role of the statement: the API roles for a direct UPDATE, the owner inside set_age_group().
CREATE OR REPLACE FUNCTION public.profiles_age_group_guard()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.age_group IS DISTINCT FROM OLD.age_group AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'age_group_rpc_only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS tr_profiles_age_group_guard ON public.profiles;
CREATE TRIGGER tr_profiles_age_group_guard
  BEFORE UPDATE OF age_group ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_age_group_guard();

-- Rights: no direct write of the column; the function for signed-in people only.
REVOKE UPDATE (age_group) ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_age_group(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_age_group(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.profiles_age_group_guard() FROM PUBLIC, anon, authenticated;

COMMIT;
