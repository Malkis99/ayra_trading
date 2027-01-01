-- Versioned Universe content. Imports create draft revisions; publishing is a separate operation.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE public.universe_content_revisions (
  content_id text NOT NULL CHECK (content_id ~ '^[a-z][a-z0-9_]{0,39}\.[a-z][a-z0-9_]{0,79}$'),
  revision integer NOT NULL CHECK (revision > 0),
  kind text NOT NULL CHECK (kind IN ('character','skin','equipment','animation','background','title','quest','campaign','event')),
  feature text NOT NULL CHECK (feature ~ '^[a-z][a-zA-Z0-9_]{0,79}$'),
  names jsonb NOT NULL CHECK (jsonb_typeof(names) = 'object' AND names ?& ARRAY['ru','en'] AND jsonb_typeof(names->'ru') = 'string' AND jsonb_typeof(names->'en') = 'string' AND length(names->>'ru') BETWEEN 1 AND 120 AND length(names->>'en') BETWEEN 1 AND 120),
  definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (content_id, revision),
  CHECK (split_part(content_id, '.', 1) = kind)
);
CREATE INDEX universe_content_kind_id ON public.universe_content_revisions (kind, content_id, revision);
CREATE TABLE public.universe_content_publications (
  content_id text PRIMARY KEY,
  revision integer NOT NULL,
  active boolean NOT NULL DEFAULT true,
  changed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (content_id, revision) REFERENCES public.universe_content_revisions(content_id, revision)
);
ALTER TABLE public.universe_content_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.universe_content_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.universe_content_revisions, public.universe_content_publications FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.universe_content_revisions, public.universe_content_publications TO anon, authenticated;
GRANT SELECT, INSERT ON public.universe_content_revisions TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.universe_content_publications TO service_role;
CREATE POLICY universe_published_pointer ON public.universe_content_publications FOR SELECT TO anon, authenticated USING (active);
CREATE POLICY universe_published_revision ON public.universe_content_revisions FOR SELECT TO anon, authenticated USING (
  EXISTS (SELECT 1 FROM public.universe_content_publications p WHERE p.content_id = universe_content_revisions.content_id AND p.revision = universe_content_revisions.revision AND p.active)
);
COMMIT;
