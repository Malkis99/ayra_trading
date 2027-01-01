BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000036a1', 'billing-a@example.com'),
  ('00000000-0000-0000-0000-0000000036b1', 'billing-b@example.com');
INSERT INTO public.billing_entitlements (user_id, plan, status, paid_through) VALUES
  ('00000000-0000-0000-0000-0000000036a1', 'Pro', 'active', now() + interval '1 month'),
  ('00000000-0000-0000-0000-0000000036b1', 'Elite', 'active', now() + interval '1 month');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000036a1', true);
DO $$
DECLARE statement text; blocked boolean;
BEGIN
  IF (SELECT count(*) FROM public.billing_entitlements) <> 1
     OR (SELECT plan FROM public.billing_entitlements) <> 'Pro' THEN
    RAISE EXCEPTION 'billing: cross-account disclosure';
  END IF;
  FOREACH statement IN ARRAY ARRAY[
    'UPDATE public.billing_entitlements SET plan = ''Elite''',
    'DELETE FROM public.billing_entitlements',
    'INSERT INTO public.billing_entitlements (user_id, plan, status, paid_through) VALUES (''00000000-0000-0000-0000-0000000036a1'', ''Elite'', ''active'', now())'
  ] LOOP
    blocked := false;
    BEGIN EXECUTE statement; EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
    IF NOT blocked THEN RAISE EXCEPTION 'billing: client write allowed'; END IF;
  END LOOP;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM * FROM public.billing_entitlements; RAISE EXCEPTION 'billing: anonymous read';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

INSERT INTO public.account_deletions (user_id) VALUES ('00000000-0000-0000-0000-0000000036a1');
DO $$ BEGIN
  BEGIN UPDATE public.billing_entitlements SET plan = 'Elite' WHERE user_id = '00000000-0000-0000-0000-0000000036a1';
    RAISE EXCEPTION 'billing: deletion guard missing';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000036a1';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.billing_entitlements WHERE user_id = '00000000-0000-0000-0000-0000000036a1') THEN
    RAISE EXCEPTION 'billing: entitlement survives account deletion';
  END IF;
END $$;
ROLLBACK;
