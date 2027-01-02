BEGIN;
DROP FUNCTION IF EXISTS public.process_billing_expiry_notifications(integer);
DROP TRIGGER IF EXISTS tr_billing_entitlement_notice ON public.billing_entitlements;
DROP FUNCTION IF EXISTS public.billing_entitlement_notice();
DROP FUNCTION IF EXISTS public.write_billing_notice(uuid,text,text,timestamptz);
ALTER TABLE public.billing_entitlements DROP COLUMN IF EXISTS expiry_notified_through;
COMMIT;
