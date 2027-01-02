BEGIN;
CREATE OR REPLACE FUNCTION public.ayra_admin_sandbox_finance()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'orders', (SELECT jsonb_build_object(
      'pending', count(*) FILTER (WHERE status='pending'),
      'confirmed', count(*) FILTER (WHERE status='confirmed' AND paid_through>now()),
      'ending', count(*) FILTER (WHERE status='ending' AND paid_through>now()),
      'inactive', count(*) FILTER (WHERE status='inactive' OR (status IN ('confirmed','ending') AND (paid_through IS NULL OR paid_through<=now())))
    ) FROM public.billing_test_orders),
    'transactions', (SELECT jsonb_build_object(
      'total', count(*),
      'paid', count(*) FILTER (WHERE status='paid'),
      'refunded', count(*) FILTER (WHERE status='refunded' OR refunded_amount>0),
      'disputed', count(*) FILTER (WHERE status IN ('chargeback','chargedBack','disputed')),
      'other', count(*) FILTER (WHERE status NOT IN ('paid','refunded','chargeback','chargedBack','disputed')),
      'paidCents', coalesce(sum(amount_paid) FILTER (WHERE status='paid'),0),
      'refundCents', coalesce(sum(refunded_amount),0)
    ) FROM public.billing_test_transactions),
    'changes', (SELECT jsonb_build_object(
      'submitting', count(*) FILTER (WHERE state='submitting'),
      'scheduled', count(*) FILTER (WHERE state='scheduled'),
      'uncertain', count(*) FILTER (WHERE state='uncertain'),
      'completed', count(*) FILTER (WHERE state='completed'),
      'rejected', count(*) FILTER (WHERE state='rejected')
    ) FROM public.billing_test_plan_changes),
    'events', (SELECT count(*) FROM public.billing_test_events),
    'asOf', now()
  );
$$;
REVOKE ALL ON FUNCTION public.ayra_admin_sandbox_finance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ayra_admin_sandbox_finance() TO service_role;
COMMIT;
