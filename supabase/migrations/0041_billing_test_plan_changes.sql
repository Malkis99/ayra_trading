BEGIN;
ALTER TABLE public.billing_test_orders ADD COLUMN IF NOT EXISTS current_plan text CHECK(current_plan IN ('Pro','Elite'));
ALTER TABLE public.billing_test_transactions ADD COLUMN IF NOT EXISTS transaction_plan text CHECK(transaction_plan IN ('Pro','Elite'));
UPDATE public.billing_test_transactions t SET transaction_plan=o.plan FROM public.billing_test_orders o WHERE t.request_id=o.request_id AND t.transaction_plan IS NULL AND o.current_plan IS NULL;
CREATE TABLE IF NOT EXISTS public.billing_test_plan_changes (
 id uuid PRIMARY KEY,
 request_id uuid NOT NULL,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 FOREIGN KEY(request_id,user_id) REFERENCES public.billing_test_orders(request_id,user_id) ON DELETE CASCADE,
 source_plan text NOT NULL CHECK(source_plan IN ('Pro','Elite')),
 target_plan text NOT NULL CHECK(target_plan IN ('Free','Pro','Elite') AND target_plan<>source_plan),
 state text NOT NULL DEFAULT 'submitting' CHECK(state IN ('submitting','scheduled','uncertain','completed','rejected')),
 previous_transaction text NOT NULL,
 applied_transaction text,
 estimated_due integer NOT NULL CHECK(estimated_due>=0),
 effective_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS billing_test_change_one_open ON public.billing_test_plan_changes(user_id) WHERE state IN ('submitting','scheduled','uncertain');
ALTER TABLE public.billing_test_plan_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_test_plan_changes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.billing_test_plan_changes TO service_role;
DROP TRIGGER IF EXISTS tr_billing_test_plan_changes_account_deletion ON public.billing_test_plan_changes;
CREATE TRIGGER tr_billing_test_plan_changes_account_deletion BEFORE INSERT OR UPDATE ON public.billing_test_plan_changes
FOR EACH ROW EXECUTE FUNCTION public.account_deletion_guard('user_id');

CREATE OR REPLACE FUNCTION public.record_billing_test_snapshot_v2(
  p_request uuid, p_checkout text, p_subscription text, p_customer text,
  p_status text, p_paid_through timestamptz, p_observed timestamptz,
  p_transactions jsonb, p_latest text, p_event text, p_digest text, p_type text, p_provider_plan text, p_provider_status text
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE o public.billing_test_orders%ROWTYPE; t jsonb; existing public.billing_test_events%ROWTYPE; c public.billing_test_plan_changes%ROWTYPE; active_plan text; minimum_due integer; verified boolean;
BEGIN
  SELECT * INTO STRICT o FROM public.billing_test_orders WHERE request_id=p_request FOR UPDATE;
  IF (o.checkout_id IS NOT NULL AND o.checkout_id IS DISTINCT FROM p_checkout)
    OR (o.subscription_id IS NOT NULL AND o.subscription_id IS DISTINCT FROM p_subscription)
    OR (o.customer_id IS NOT NULL AND o.customer_id IS DISTINCT FROM p_customer) THEN
    RAISE EXCEPTION 'sandbox_binding_mismatch';
  END IF;
  active_plan := coalesce(o.current_plan,o.plan);
  SELECT * INTO c FROM public.billing_test_plan_changes WHERE request_id=p_request AND state IN ('submitting','scheduled','uncertain') ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF p_provider_plan IS DISTINCT FROM active_plan AND (c.id IS NULL OR c.target_plan IS DISTINCT FROM p_provider_plan) THEN RAISE EXCEPTION 'sandbox_plan_binding_mismatch'; END IF;
  IF p_event IS NOT NULL THEN
    INSERT INTO public.billing_test_events(event_id,request_id,user_id,digest,event_type)
    VALUES(p_event,p_request,o.user_id,p_digest,p_type) ON CONFLICT(event_id) DO NOTHING;
    IF NOT FOUND THEN
      SELECT * INTO STRICT existing FROM public.billing_test_events WHERE event_id=p_event;
      IF existing.digest<>p_digest OR existing.request_id<>p_request THEN RAISE EXCEPTION 'sandbox_event_collision'; END IF;
      RETURN;
    END IF;
  END IF;
  -- A refund or chargeback can never be erased by a stale paid snapshot.
  FOR t IN SELECT * FROM jsonb_array_elements(p_transactions) LOOP
    INSERT INTO public.billing_test_transactions AS old(transaction_id,request_id,user_id,amount_paid,refunded_amount,currency,status,period_end,observed_at,transaction_plan)
    VALUES(t->>'id',p_request,o.user_id,(t->>'amountPaid')::int,(t->>'refundedAmount')::int,'USD',t->>'status',(t->>'periodEnd')::timestamptz,p_observed,CASE WHEN t->>'id'=p_latest AND p_provider_plan=active_plan THEN active_plan ELSE NULL END)
    ON CONFLICT(transaction_id) DO UPDATE SET
      amount_paid=CASE WHEN old.status NOT IN ('paid','refunded','chargeback','chargedBack','disputed') AND excluded.status='paid' AND excluded.observed_at>=old.observed_at THEN excluded.amount_paid ELSE old.amount_paid END,
      period_end=CASE WHEN old.status NOT IN ('paid','refunded','chargeback','chargedBack','disputed') AND excluded.status='paid' AND excluded.observed_at>=old.observed_at THEN excluded.period_end ELSE old.period_end END,
      refunded_amount=greatest(old.refunded_amount,excluded.refunded_amount),
      status=CASE WHEN old.status IN ('refunded','chargeback','chargedBack','disputed') THEN old.status ELSE excluded.status END,
      observed_at=greatest(old.observed_at,excluded.observed_at)
    WHERE old.request_id=excluded.request_id AND (excluded.observed_at>=old.observed_at OR excluded.refunded_amount>old.refunded_amount OR excluded.status IN ('refunded','chargeback','chargedBack','disputed'));
    IF EXISTS (SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=t->>'id' AND request_id<>p_request) THEN
      RAISE EXCEPTION 'sandbox_transaction_collision';
    END IF;
  END LOOP;
  IF p_observed>=o.observed_at THEN
    IF p_provider_plan<>active_plan THEN
      minimum_due := CASE WHEN c.source_plan='Pro' AND c.target_plan='Elite' THEN c.estimated_due ELSE 1290 END;
      SELECT EXISTS(SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=p_latest AND request_id=p_request
        AND transaction_id<>c.previous_transaction AND status='paid' AND refunded_amount=0
        AND period_end>now() AND period_end>=p_paid_through AND amount_paid>=minimum_due AND amount_paid<=CASE p_provider_plan WHEN 'Pro' THEN 1290 ELSE 2490 END) INTO verified;
      IF verified AND p_paid_through>now() AND p_provider_status='active' AND (c.source_plan='Pro' OR now()>=c.effective_at) THEN
        UPDATE public.billing_test_plan_changes SET state='completed',applied_transaction=p_latest,updated_at=now() WHERE id=c.id;
        UPDATE public.billing_test_transactions SET transaction_plan=p_provider_plan WHERE transaction_id=p_latest;
        UPDATE public.billing_test_orders SET current_plan=p_provider_plan, status='confirmed',paid_through=p_paid_through,latest_transaction_id=p_latest,observed_at=p_observed WHERE request_id=p_request;
      ELSE
        -- A product change alone cannot replace the previously paid access period.
        UPDATE public.billing_test_orders SET observed_at=p_observed,
          status=CASE WHEN paid_through<=now() OR EXISTS(SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=o.latest_transaction_id AND (refunded_amount>0 OR status IN ('refunded','chargeback','chargedBack','disputed'))) THEN 'inactive' ELSE status END
          WHERE request_id=p_request;
      END IF;
    ELSE
      minimum_due := CASE active_plan WHEN 'Pro' THEN 1290 ELSE 2490 END;
      SELECT coalesce(min(estimated_due),minimum_due) INTO minimum_due FROM public.billing_test_plan_changes WHERE request_id=p_request AND state='completed' AND applied_transaction=p_latest AND target_plan=active_plan;
      SELECT EXISTS(SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=p_latest AND request_id=p_request
        AND status='paid' AND refunded_amount=0 AND period_end>now() AND period_end>=p_paid_through AND amount_paid>=minimum_due) INTO verified;
      UPDATE public.billing_test_orders SET checkout_id=p_checkout,subscription_id=p_subscription,customer_id=p_customer,
        status=CASE WHEN p_provider_status IN ('active','scheduled_cancel') AND verified AND p_paid_through>now()
          THEN CASE WHEN p_provider_status='scheduled_cancel' THEN 'ending' ELSE 'confirmed' END
          WHEN p_status='pending' THEN 'pending' ELSE 'inactive' END,
        paid_through=p_paid_through,latest_transaction_id=p_latest,observed_at=p_observed WHERE request_id=p_request;
      IF c.target_plan='Free' AND p_provider_status IN ('canceled','expired') THEN
        UPDATE public.billing_test_plan_changes SET state='completed',updated_at=now() WHERE id=c.id;
      END IF;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=o.latest_transaction_id AND request_id=p_request AND (refunded_amount>0 OR status IN ('refunded','chargeback','chargedBack','disputed'))) THEN
    UPDATE public.billing_test_orders SET status='inactive' WHERE request_id=p_request;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.record_billing_test_snapshot_v2(uuid,text,text,text,text,timestamptz,timestamptz,jsonb,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_billing_test_snapshot_v2(uuid,text,text,text,text,timestamptz,timestamptz,jsonb,text,text,text,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_billing_test_order_v2(p_request uuid,p_user uuid,p_plan text)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  IF EXISTS(SELECT 1 FROM public.billing_test_orders WHERE user_id=p_user
     AND (status='pending' OR (status IN ('confirmed','ending') AND paid_through>now())))
    OR EXISTS(SELECT 1 FROM public.billing_test_plan_changes WHERE user_id=p_user AND state IN ('submitting','scheduled','uncertain')) THEN
    RAISE EXCEPTION 'sandbox_active_order_exists';
  END IF;
  INSERT INTO public.billing_test_orders(request_id,user_id,plan) VALUES(p_request,p_user,p_plan);
END $$;
REVOKE ALL ON FUNCTION public.reserve_billing_test_order_v2(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_billing_test_order_v2(uuid,uuid,text) TO service_role;
COMMIT;
