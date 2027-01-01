BEGIN;
CREATE TABLE IF NOT EXISTS public.billing_test_orders (
  request_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('Pro','Elite')),
  checkout_id text UNIQUE,
  subscription_id text UNIQUE,
  customer_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','ending','inactive')),
  paid_through timestamptz,
  latest_transaction_id text,
  observed_at timestamptz NOT NULL DEFAULT '-infinity',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(request_id,user_id)
);
CREATE INDEX IF NOT EXISTS billing_test_orders_user_plan ON public.billing_test_orders(user_id,plan,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS billing_test_orders_one_pending ON public.billing_test_orders(user_id,plan) WHERE status='pending';
CREATE TABLE IF NOT EXISTS public.billing_test_transactions (
  transaction_id text PRIMARY KEY,
  request_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  FOREIGN KEY(request_id,user_id) REFERENCES public.billing_test_orders(request_id,user_id) ON DELETE CASCADE,
  amount_paid integer NOT NULL CHECK (amount_paid >= 0),
  refunded_amount integer NOT NULL CHECK (refunded_amount >= 0),
  currency text NOT NULL CHECK (currency = 'USD'),
  status text NOT NULL,
  period_end timestamptz NOT NULL,
  observed_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.billing_test_events (
  event_id text PRIMARY KEY,
  request_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  FOREIGN KEY(request_id,user_id) REFERENCES public.billing_test_orders(request_id,user_id) ON DELETE CASCADE,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  event_type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_test_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_test_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_test_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_test_orders, public.billing_test_transactions, public.billing_test_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.billing_test_orders, public.billing_test_transactions, public.billing_test_events TO service_role;
DROP TRIGGER IF EXISTS tr_billing_test_orders_account_deletion ON public.billing_test_orders;
CREATE TRIGGER tr_billing_test_orders_account_deletion BEFORE INSERT OR UPDATE ON public.billing_test_orders
FOR EACH ROW EXECUTE FUNCTION public.account_deletion_guard('user_id');

DROP TRIGGER IF EXISTS tr_billing_test_transactions_account_deletion ON public.billing_test_transactions;
CREATE TRIGGER tr_billing_test_transactions_account_deletion BEFORE INSERT OR UPDATE ON public.billing_test_transactions
FOR EACH ROW EXECUTE FUNCTION public.account_deletion_guard('user_id');
DROP TRIGGER IF EXISTS tr_billing_test_events_account_deletion ON public.billing_test_events;
CREATE TRIGGER tr_billing_test_events_account_deletion BEFORE INSERT OR UPDATE ON public.billing_test_events
FOR EACH ROW EXECUTE FUNCTION public.account_deletion_guard('user_id');

-- The order row serializes reconciliation and webhook delivery; no live entitlement is touched.
CREATE OR REPLACE FUNCTION public.record_billing_test_snapshot(
  p_request uuid, p_checkout text, p_subscription text, p_customer text,
  p_status text, p_paid_through timestamptz, p_observed timestamptz,
  p_transactions jsonb, p_latest text, p_event text, p_digest text, p_type text
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE o public.billing_test_orders%ROWTYPE; t jsonb; existing public.billing_test_events%ROWTYPE;
BEGIN
  SELECT * INTO STRICT o FROM public.billing_test_orders WHERE request_id=p_request FOR UPDATE;
  IF (o.checkout_id IS NOT NULL AND o.checkout_id IS DISTINCT FROM p_checkout)
    OR (o.subscription_id IS NOT NULL AND o.subscription_id IS DISTINCT FROM p_subscription)
    OR (o.customer_id IS NOT NULL AND o.customer_id IS DISTINCT FROM p_customer) THEN
    RAISE EXCEPTION 'sandbox_binding_mismatch';
  END IF;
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
    INSERT INTO public.billing_test_transactions AS old(transaction_id,request_id,user_id,amount_paid,refunded_amount,currency,status,period_end,observed_at)
    VALUES(t->>'id',p_request,o.user_id,(t->>'amountPaid')::int,(t->>'refundedAmount')::int,'USD',t->>'status',(t->>'periodEnd')::timestamptz,p_observed)
    ON CONFLICT(transaction_id) DO UPDATE SET
      refunded_amount=greatest(old.refunded_amount,excluded.refunded_amount),
      status=CASE WHEN old.status IN ('refunded','chargeback','chargedBack','disputed') THEN old.status ELSE excluded.status END,
      observed_at=greatest(old.observed_at,excluded.observed_at)
    WHERE old.request_id=excluded.request_id AND (excluded.observed_at>=old.observed_at OR excluded.refunded_amount>old.refunded_amount OR excluded.status IN ('refunded','chargeback','chargedBack','disputed'));
    IF EXISTS (SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=t->>'id' AND request_id<>p_request) THEN
      RAISE EXCEPTION 'sandbox_transaction_collision';
    END IF;
  END LOOP;
  IF p_observed>=o.observed_at THEN
    UPDATE public.billing_test_orders SET checkout_id=p_checkout,subscription_id=p_subscription,customer_id=p_customer,
      status=CASE WHEN p_status IN ('confirmed','ending') AND NOT EXISTS (
        SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=p_latest AND request_id=p_request
        AND status='paid' AND refunded_amount=0 AND period_end>now() AND amount_paid>=CASE o.plan WHEN 'Pro' THEN 1290 ELSE 2490 END
      ) THEN 'inactive' ELSE p_status END, paid_through=p_paid_through, latest_transaction_id=p_latest, observed_at=p_observed
      WHERE request_id=p_request;
  ELSIF EXISTS (SELECT 1 FROM public.billing_test_transactions WHERE transaction_id=o.latest_transaction_id AND request_id=p_request AND (refunded_amount>0 OR status IN ('refunded','chargeback','chargedBack','disputed'))) THEN
    UPDATE public.billing_test_orders SET status='inactive' WHERE request_id=p_request;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.record_billing_test_snapshot(uuid,text,text,text,text,timestamptz,timestamptz,jsonb,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_billing_test_snapshot(uuid,text,text,text,text,timestamptz,timestamptz,jsonb,text,text,text,text) TO service_role;
COMMIT;
