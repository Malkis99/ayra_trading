BEGIN;
DO $$
BEGIN
  IF to_regclass('public.universe_content_revisions') IS NOT NULL THEN
    DROP POLICY IF EXISTS universe_published_revision ON public.universe_content_revisions;
  END IF;
END $$;
DROP TABLE IF EXISTS public.universe_content_publications;
DROP TABLE IF EXISTS public.universe_content_revisions;
COMMIT;
