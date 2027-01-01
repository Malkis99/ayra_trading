BEGIN;
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000004001','ledger@example.com');
INSERT INTO public.billing_test_orders(request_id,user_id,plan) VALUES ('00000000-0000-0000-0000-000000004002','00000000-0000-0000-0000-000000004001','Pro');
DO $$
DECLARE rid uuid := '00000000-0000-0000-0000-000000004002';
  paid jsonb := jsonb_build_array(jsonb_build_object('id','tran_1','amountPaid',1290,'refundedAmount',0,'status','paid','periodEnd',now()+interval '30 days'));
  refunded jsonb := jsonb_build_array(jsonb_build_object('id','tran_1','amountPaid',1290,'refundedAmount',1290,'status','refunded','periodEnd',now()+interval '30 days'));
BEGIN
  PERFORM public.record_billing_test_snapshot(rid,'ch_1','sub_1','cust_1','confirmed',now()+interval '30 days',now(),paid,'tran_1','evt_1',repeat('a',64),'subscription.paid');
  PERFORM public.record_billing_test_snapshot(rid,'ch_1','sub_1','cust_1','confirmed',now()+interval '30 days',now(),paid,'tran_1','evt_1',repeat('a',64),'subscription.paid');
  IF (SELECT count(*) FROM public.billing_test_events)<>1 OR (SELECT count(*) FROM public.billing_test_transactions)<>1 OR (SELECT status FROM public.billing_test_orders WHERE request_id=rid)<>'confirmed' THEN RAISE EXCEPTION 'payment or dedupe failed'; END IF;
  PERFORM public.record_billing_test_snapshot(rid,'ch_1','sub_1','cust_1','inactive',now()+interval '30 days',now()+interval '1 second',refunded,'tran_1','evt_2',repeat('b',64),'refund.created');
  PERFORM public.record_billing_test_snapshot(rid,'ch_1','sub_1','cust_1','confirmed',now()+interval '30 days',now()+interval '2 seconds',paid,'tran_1','evt_3',repeat('c',64),'subscription.paid');
  IF (SELECT status FROM public.billing_test_orders WHERE request_id=rid)<>'inactive' OR (SELECT refunded_amount FROM public.billing_test_transactions WHERE transaction_id='tran_1')<>1290 THEN RAISE EXCEPTION 'refund regressed'; END IF;
  BEGIN
    PERFORM public.record_billing_test_snapshot(rid,'ch_2','sub_1','cust_1','confirmed',now(),now(),paid,'tran_1',null,null,null);
    RAISE EXCEPTION 'binding accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'sandbox_binding_mismatch' THEN RAISE; END IF; END;
  IF EXISTS(SELECT 1 FROM public.billing_entitlements WHERE user_id='00000000-0000-0000-0000-000000004001') THEN RAISE EXCEPTION 'sandbox granted live access'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM * FROM public.billing_test_orders; RAISE EXCEPTION 'client access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DELETE FROM auth.users WHERE id='00000000-0000-0000-0000-000000004001';
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.billing_test_orders) OR EXISTS(SELECT 1 FROM public.billing_test_events) OR EXISTS(SELECT 1 FROM public.billing_test_transactions) THEN RAISE EXCEPTION 'deletion failed'; END IF;
END $$;
ROLLBACK;
