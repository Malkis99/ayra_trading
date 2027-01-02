BEGIN;
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000004201','finance@example.com');
INSERT INTO public.billing_test_orders(request_id,user_id,plan,status,paid_through) VALUES
 ('00000000-0000-0000-0000-000000004202','00000000-0000-0000-0000-000000004201','Pro','confirmed',now()+interval '1 day'),
 ('00000000-0000-0000-0000-000000004203','00000000-0000-0000-0000-000000004201','Elite','confirmed',now()-interval '1 day');
INSERT INTO public.billing_test_transactions(transaction_id,request_id,user_id,amount_paid,refunded_amount,currency,status,period_end,observed_at)
SELECT id,'00000000-0000-0000-0000-000000004202','00000000-0000-0000-0000-000000004201',amount,refund,'USD',status,now(),now()
FROM (VALUES ('finance-paid',1290,0,'paid'),('finance-partial',2490,100,'paid'),('finance-refunded',1290,1290,'refunded'),('finance-disputed',2490,0,'disputed'),('finance-other',0,0,'pending')) AS t(id,amount,refund,status);
INSERT INTO public.billing_test_plan_changes(id,request_id,user_id,source_plan,target_plan,state,previous_transaction,estimated_due,effective_at)
VALUES ('00000000-0000-0000-0000-000000004204','00000000-0000-0000-0000-000000004202','00000000-0000-0000-0000-000000004201','Pro','Elite','uncertain','finance-paid',1200,now());
SET LOCAL ROLE service_role;
DO $$
DECLARE summary jsonb := public.ayra_admin_sandbox_finance();
BEGIN
 IF summary->'orders' <> '{"pending":0,"confirmed":1,"ending":0,"inactive":1}'::jsonb THEN RAISE EXCEPTION 'order totals: %',summary; END IF;
 IF summary->'transactions' <> '{"total":5,"paid":2,"refunded":2,"disputed":1,"other":1,"paidCents":3780,"refundCents":1390}'::jsonb THEN RAISE EXCEPTION 'transaction totals: %',summary; END IF;
 IF (summary#>>'{changes,uncertain}')::int<>1 OR (summary->>'events')::int<>0 THEN RAISE EXCEPTION 'change/event totals: %',summary; END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
 IF has_function_privilege('anon','public.ayra_admin_sandbox_finance()','EXECUTE') OR has_function_privilege('authenticated','public.ayra_admin_sandbox_finance()','EXECUTE') THEN RAISE EXCEPTION 'finance exposed'; END IF;
END $$;
ROLLBACK;
