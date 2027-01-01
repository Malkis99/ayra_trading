BEGIN;
DROP FUNCTION IF EXISTS public.universe_owner_publication(uuid,text,text,integer,integer,boolean);
DROP FUNCTION IF EXISTS public.universe_owner_import(uuid,jsonb);
DROP FUNCTION IF EXISTS public.universe_owner_list(text,integer,integer);
DROP TABLE IF EXISTS public.universe_content_audit;
COMMIT;
