-- Subscription access read model. Apply only after review in staging.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE IF NOT EXISTS public.billing_entitlements (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('Pro', 'Elite')),
  status text NOT NULL CHECK (status IN ('active', 'ending', 'past_due', 'revoked')),
  paid_through timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_entitlements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.billing_entitlements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_entitlements TO service_role;
DROP POLICY IF EXISTS billing_entitlements_read_own ON public.billing_entitlements;
CREATE POLICY billing_entitlements_read_own ON public.billing_entitlements
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP TRIGGER IF EXISTS tr_billing_entitlements_account_deletion ON public.billing_entitlements;
CREATE TRIGGER tr_billing_entitlements_account_deletion BEFORE INSERT OR UPDATE ON public.billing_entitlements
  FOR EACH ROW EXECUTE FUNCTION public.account_deletion_guard('user_id');
DO $$
BEGIN
  IF has_table_privilege('anon', 'public.billing_entitlements', 'SELECT')
     OR has_table_privilege('authenticated', 'public.billing_entitlements', 'INSERT')
     OR has_table_privilege('authenticated', 'public.billing_entitlements', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.billing_entitlements', 'DELETE') THEN
    RAISE EXCEPTION 'billing_entitlements_invalid_client_privileges';
  END IF;
END $$;
COMMIT;
