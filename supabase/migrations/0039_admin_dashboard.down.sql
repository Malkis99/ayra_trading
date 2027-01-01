BEGIN;
DROP FUNCTION IF EXISTS public.ayra_admin_audit(bigint,integer);
DROP FUNCTION IF EXISTS public.ayra_admin_accounts(text,text,boolean,integer,integer);
DROP FUNCTION IF EXISTS public.ayra_admin_overview();
COMMIT;
