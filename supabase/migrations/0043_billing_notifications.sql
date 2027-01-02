BEGIN;
-- Delivery metadata only: no subscription rights or charge is altered.
ALTER TABLE public.billing_entitlements ADD COLUMN IF NOT EXISTS expiry_notified_through timestamptz;
CREATE OR REPLACE FUNCTION public.write_billing_notice(p_user uuid, p_type text, p_plan text, p_through timestamptz)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF p_type NOT IN ('billing_activated','billing_renewed','billing_ending','billing_past_due','billing_revoked','billing_plan_changed','billing_expired') THEN
    RAISE EXCEPTION 'invalid_billing_notice';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notification_settings WHERE user_id=p_user AND all_disabled)
    OR EXISTS (SELECT 1 FROM public.notification_preferences WHERE user_id=p_user AND type_code=p_type AND channel_code='site' AND NOT enabled) THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications(user_id,event_key,type_code,payload,href)
  VALUES(p_user,'billing:'||p_plan||':'||extract(epoch FROM p_through)::text,p_type,
    jsonb_build_object('billing_plan',p_plan,'paid_through',p_through),'/profile/subscription')
  ON CONFLICT(user_id,event_key,type_code) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.write_billing_notice(uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.write_billing_notice(uuid,text,text,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.billing_entitlement_notice() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE kind text;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status='active' AND NEW.paid_through>now() THEN kind:='billing_activated'; END IF;
  ELSIF NEW.status='revoked' AND OLD.status<>'revoked' THEN kind:='billing_revoked';
  ELSIF NEW.status='past_due' AND OLD.status<>'past_due' THEN kind:='billing_past_due';
  ELSIF NEW.status='ending' AND OLD.status<>'ending' AND NEW.paid_through>now() THEN kind:='billing_ending';
  ELSIF NEW.status IN ('active','ending','past_due') AND NEW.paid_through>now() THEN
    IF OLD.status='revoked' OR OLD.paid_through<=now() THEN kind:='billing_activated';
    ELSIF NEW.plan<>OLD.plan THEN kind:='billing_plan_changed';
    ELSIF NEW.paid_through>OLD.paid_through THEN kind:='billing_renewed'; END IF;
  END IF;
  IF kind IS NOT NULL THEN
    PERFORM public.write_billing_notice(NEW.user_id,kind,NEW.plan,NEW.paid_through);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.billing_entitlement_notice() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_entitlement_notice() TO service_role;
DROP TRIGGER IF EXISTS tr_billing_entitlement_notice ON public.billing_entitlements;
CREATE TRIGGER tr_billing_entitlement_notice AFTER INSERT OR UPDATE OF plan,status,paid_through ON public.billing_entitlements
FOR EACH ROW EXECUTE FUNCTION public.billing_entitlement_notice();

-- Run in bounded batches by a privileged, independently scheduled job.
-- A durable marker prevents repeat notices even if the inbox item is deleted.
CREATE OR REPLACE FUNCTION public.process_billing_expiry_notifications(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE row public.billing_entitlements%ROWTYPE; processed integer:=0;
BEGIN
  IF p_limit IS NULL OR p_limit<1 OR p_limit>500 THEN RAISE EXCEPTION 'invalid_batch_size'; END IF;
  FOR row IN SELECT * FROM public.billing_entitlements
    WHERE status IN ('active','ending','past_due') AND paid_through<=now()
      AND paid_through>now()-interval '90 days'
      AND expiry_notified_through IS DISTINCT FROM paid_through
    ORDER BY paid_through,user_id LIMIT p_limit FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      UPDATE public.billing_entitlements SET expiry_notified_through=row.paid_through WHERE user_id=row.user_id;
      PERFORM public.write_billing_notice(row.user_id,'billing_expired',row.plan,row.paid_through);
      processed:=processed+1;
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE '%account_deletion_in_progress%' THEN RAISE; END IF;
    END;
  END LOOP;
  RETURN processed;
END $$;
REVOKE ALL ON FUNCTION public.process_billing_expiry_notifications(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.process_billing_expiry_notifications(integer) TO service_role;
COMMIT;
