BEGIN;
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000004101','plan-change@example.com');
DO $$
DECLARE uid uuid := '00000000-0000-0000-0000-000000004101'; rid uuid := '00000000-0000-0000-0000-000000004102';
  change_id uuid := '00000000-0000-0000-0000-000000004103'; downgrade_id uuid := '00000000-0000-0000-0000-000000004104';
  oldpay jsonb := jsonb_build_array(jsonb_build_object('id','tran_pc_old','amountPaid',1290,'refundedAmount',0,'status','paid','periodEnd',now()+interval '15 days'));
  upgradepay jsonb := jsonb_build_array(jsonb_build_object('id','tran_pc_new','amountPaid',1845,'refundedAmount',0,'status','paid','periodEnd',now()+interval '30 days'));
  downgradepay jsonb := jsonb_build_array(jsonb_build_object('id','tran_pc_pro','amountPaid',1290,'refundedAmount',0,'status','paid','periodEnd',now()+interval '30 days'));
BEGIN
  PERFORM public.reserve_billing_test_order_v2(rid,uid,'Pro');
  BEGIN
    PERFORM public.reserve_billing_test_order_v2(gen_random_uuid(),uid,'Elite');
    RAISE EXCEPTION 'duplicate checkout accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'sandbox_active_order_exists' THEN RAISE; END IF; END;
  PERFORM public.record_billing_test_snapshot_v2(rid,'ch_pc','sub_pc','cust_pc','confirmed',now()+interval '15 days',now(),oldpay,'tran_pc_old',null,null,null,'Pro','active');
  INSERT INTO public.billing_test_plan_changes(id,request_id,user_id,source_plan,target_plan,previous_transaction,estimated_due,effective_at)
    VALUES(change_id,rid,uid,'Pro','Elite','tran_pc_old',1845,now());
  PERFORM public.record_billing_test_snapshot_v2(rid,'ch_pc','sub_pc','cust_pc','inactive',now()+interval '30 days',now()+interval '1 second',oldpay,'tran_pc_old',null,null,null,'Elite','active');
  IF (SELECT coalesce(current_plan,plan) FROM public.billing_test_orders WHERE request_id=rid)<>'Pro' THEN RAISE EXCEPTION 'unpaid upgrade'; END IF;
  PERFORM public.record_billing_test_snapshot_v2(rid,'ch_pc','sub_pc','cust_pc','inactive',now()+interval '30 days',now()+interval '2 seconds',upgradepay,'tran_pc_new','evt_pc',repeat('a',64),'subscription.paid','Elite','active');
  IF (SELECT current_plan FROM public.billing_test_orders WHERE request_id=rid)<>'Elite' OR (SELECT state FROM public.billing_test_plan_changes WHERE id=change_id)<>'completed' THEN RAISE EXCEPTION 'verified upgrade did not apply'; END IF;
  IF (SELECT transaction_plan FROM public.billing_test_transactions WHERE transaction_id='tran_pc_old')<>'Pro' OR (SELECT transaction_plan FROM public.billing_test_transactions WHERE transaction_id='tran_pc_new')<>'Elite' THEN RAISE EXCEPTION 'history altered'; END IF;
  PERFORM public.record_billing_test_snapshot_v2(rid,'ch_pc','sub_pc','cust_pc','inactive',now()+interval '30 days',now()+interval '3 seconds',upgradepay,'tran_pc_new',null,null,null,'Elite','active');
  IF (SELECT status FROM public.billing_test_orders WHERE request_id=rid)<>'confirmed' THEN RAISE EXCEPTION 'prorated payment lost on refresh'; END IF;
  INSERT INTO public.billing_test_plan_changes(id,request_id,user_id,source_plan,target_plan,previous_transaction,estimated_due,effective_at)
    VALUES(downgrade_id,rid,uid,'Elite','Pro','tran_pc_new',0,now()+interval '30 days');
  PERFORM public.record_billing_test_snapshot_v2(rid,'ch_pc','sub_pc','cust_pc','confirmed',now()+interval '30 days',now()+interval '4 seconds',downgradepay,'tran_pc_pro',null,null,null,'Pro','active');
  IF (SELECT current_plan FROM public.billing_test_orders WHERE request_id=rid)<>'Elite' THEN RAISE EXCEPTION 'early downgrade'; END IF;
  UPDATE public.billing_test_plan_changes SET effective_at=now()-interval '1 second' WHERE id=downgrade_id;
  PERFORM public.record_billing_test_snapshot_v2(rid,'ch_pc','sub_pc','cust_pc','confirmed',now()+interval '30 days',now()+interval '5 seconds',downgradepay,'tran_pc_pro',null,null,null,'Pro','active');
  IF (SELECT current_plan FROM public.billing_test_orders WHERE request_id=rid)<>'Pro' THEN RAISE EXCEPTION 'downgrade not applied'; END IF;
  IF EXISTS(SELECT 1 FROM public.billing_entitlements WHERE user_id=uid) THEN RAISE EXCEPTION 'sandbox granted live access'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM * FROM public.billing_test_plan_changes; RAISE EXCEPTION 'client access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DELETE FROM auth.users WHERE id='00000000-0000-0000-0000-000000004101';
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.billing_test_plan_changes) THEN RAISE EXCEPTION 'deletion failed'; END IF; END $$;
ROLLBACK;
