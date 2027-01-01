-- Staging rollback only: dropping this table would remove paid access records.
BEGIN;
DROP TABLE IF EXISTS public.billing_entitlements;
COMMIT;
