BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-0000-0000-000000004301','notice@example.com'),
 ('00000000-0000-0000-0000-000000004302','muted@example.com');
INSERT INTO public.notification_settings(user_id,all_disabled) VALUES ('00000000-0000-0000-0000-000000004302',true);
INSERT INTO public.billing_entitlements(user_id,plan,status,paid_through) VALUES
 ('00000000-0000-0000-0000-000000004301','Pro','active',now()+interval '30 days'),
 ('00000000-0000-0000-0000-000000004302','Elite','active',now()+interval '30 days');
DO $$
DECLARE uid uuid:='00000000-0000-0000-0000-000000004301';
BEGIN
 IF (SELECT count(*) FROM public.notifications WHERE user_id=uid AND type_code='billing_activated')<>1 THEN RAISE EXCEPTION 'activation missing'; END IF;
 IF EXISTS(SELECT 1 FROM public.notifications WHERE user_id='00000000-0000-0000-0000-000000004302') THEN RAISE EXCEPTION 'mute ignored'; END IF;
 UPDATE public.billing_entitlements SET paid_through=now()+interval '60 days' WHERE user_id=uid;
 UPDATE public.billing_entitlements SET paid_through=now()+interval '60 days' WHERE user_id=uid;
 UPDATE public.billing_entitlements SET plan='Elite' WHERE user_id=uid;
 UPDATE public.billing_entitlements SET status='ending' WHERE user_id=uid;
 UPDATE public.billing_entitlements SET status='past_due' WHERE user_id=uid;
 IF (SELECT count(*) FROM public.notifications WHERE user_id=uid)<>5 THEN RAISE EXCEPTION 'transition or deduplication failed'; END IF;
 IF (SELECT payload->>'billing_plan' FROM public.notifications WHERE user_id=uid AND type_code='billing_plan_changed')<>'Elite' THEN RAISE EXCEPTION 'wrong plan'; END IF;
 INSERT INTO public.notification_preferences(user_id,type_code,channel_code,enabled) VALUES(uid,'billing_revoked','site',false);
 UPDATE public.billing_entitlements SET status='revoked' WHERE user_id=uid;
 IF EXISTS(SELECT 1 FROM public.notifications WHERE user_id=uid AND type_code='billing_revoked') THEN RAISE EXCEPTION 'preference ignored'; END IF;
 UPDATE public.billing_entitlements SET status='active',paid_through=now()-interval '1 day' WHERE user_id=uid;
END $$;
SET LOCAL ROLE service_role;
DO $$
BEGIN
 IF public.process_billing_expiry_notifications(1)<>1 OR public.process_billing_expiry_notifications(1)<>0 THEN RAISE EXCEPTION 'expiry processing not idempotent'; END IF;
END $$;
RESET ROLE;
DO $$
DECLARE uid uuid:='00000000-0000-0000-0000-000000004301';
BEGIN
 IF (SELECT count(*) FROM public.notifications WHERE user_id=uid AND type_code='billing_expired')<>1 THEN RAISE EXCEPTION 'expiry missing'; END IF;
 DELETE FROM public.notifications WHERE user_id=uid AND type_code='billing_expired';
 IF public.process_billing_expiry_notifications(100)<>0 THEN RAISE EXCEPTION 'deleted notice regenerated'; END IF;
 IF (SELECT status FROM public.billing_entitlements WHERE user_id=uid)<>'active' THEN RAISE EXCEPTION 'expiry altered entitlement'; END IF;
 IF has_function_privilege('anon','public.process_billing_expiry_notifications(integer)','EXECUTE')
 OR has_function_privilege('authenticated','public.process_billing_expiry_notifications(integer)','EXECUTE')
 OR has_function_privilege('authenticated','public.write_billing_notice(uuid,text,text,timestamptz)','EXECUTE') THEN RAISE EXCEPTION 'producer exposed'; END IF;
END $$;
ROLLBACK;
