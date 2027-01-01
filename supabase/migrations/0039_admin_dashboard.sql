-- Read-only administration dashboard. Only the server service role may call these functions.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE FUNCTION public.ayra_admin_overview() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, auth AS $$
 SELECT jsonb_build_object(
  'accounts',(SELECT count(*) FROM auth.users),
  'verifiedAccounts',(SELECT count(*) FROM auth.users u WHERE (to_jsonb(u)->>'email_confirmed_at') IS NOT NULL),
  'pro',(SELECT count(*) FROM public.billing_entitlements b WHERE b.plan='Pro' AND b.status IN ('active','ending','past_due') AND b.paid_through>now()),
  'elite',(SELECT count(*) FROM public.billing_entitlements b WHERE b.plan='Elite' AND b.status IN ('active','ending','past_due') AND b.paid_through>now()),
  'ending',(SELECT count(*) FROM public.billing_entitlements b WHERE b.status='ending' AND b.paid_through>now()),
  'pastDue',(SELECT count(*) FROM public.billing_entitlements b WHERE b.status='past_due'),
  'revisions',(SELECT count(*) FROM public.universe_content_revisions),
  'published',(SELECT count(*) FROM public.universe_content_publications WHERE active),
  'auditEvents',(SELECT count(*) FROM public.universe_content_audit)
 )
$$;
REVOKE ALL ON FUNCTION public.ayra_admin_overview() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ayra_admin_overview() TO service_role;

CREATE FUNCTION public.ayra_admin_accounts(p_query text,p_plan text,p_billing_only boolean,p_offset integer,p_limit integer)
RETURNS TABLE (id uuid,email text,verified boolean,created_at text,plan text,subscribed_plan text,billing_status text,paid_through timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, auth AS $$
 SELECT u.id,u.email::text,(to_jsonb(u)->>'email_confirmed_at') IS NOT NULL,to_jsonb(u)->>'created_at',
 CASE WHEN b.status IN ('active','ending','past_due') AND b.paid_through>now() THEN b.plan ELSE 'Free' END,
 b.plan,b.status,b.paid_through
 FROM auth.users u LEFT JOIN public.billing_entitlements b ON b.user_id=u.id
 WHERE (coalesce(p_query,'')='' OR position(lower(p_query) in lower(coalesce(u.email,'')))>0)
 AND (NOT p_billing_only OR b.user_id IS NOT NULL)
 AND (p_plan IS NULL OR p_plan=CASE WHEN p_billing_only THEN b.plan WHEN b.status IN ('active','ending','past_due') AND b.paid_through>now() THEN b.plan ELSE 'Free' END)
 ORDER BY u.id OFFSET greatest(p_offset,0) LIMIT least(greatest(p_limit,1),101)
$$;
REVOKE ALL ON FUNCTION public.ayra_admin_accounts(text,text,boolean,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ayra_admin_accounts(text,text,boolean,integer,integer) TO service_role;

CREATE FUNCTION public.ayra_admin_audit(p_before bigint,p_limit integer)
RETURNS TABLE (id bigint,action text,content_id text,revision integer,happened_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
 SELECT a.id,a.action,a.content_id,a.revision,a.happened_at FROM public.universe_content_audit a WHERE p_before IS NULL OR a.id<p_before ORDER BY a.id DESC LIMIT least(greatest(p_limit,1),101)
$$;
REVOKE ALL ON FUNCTION public.ayra_admin_audit(bigint,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ayra_admin_audit(bigint,integer) TO service_role;
COMMIT;
