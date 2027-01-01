-- Owner catalog administration: called only by the server after verified owner authentication.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE public.universe_content_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('import','publish','retire')),
  content_id text NOT NULL,
  revision integer NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (content_id, revision) REFERENCES public.universe_content_revisions(content_id, revision)
);
ALTER TABLE public.universe_content_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.universe_content_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.universe_content_audit TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.universe_content_audit_id_seq TO service_role;

CREATE FUNCTION public.universe_owner_list(p_after_id text, p_after_revision integer, p_limit integer)
RETURNS TABLE (content_id text, revision integer, kind text, feature text, names jsonb, definition jsonb, created_at timestamptz, current_revision integer, current_active boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT c.content_id,c.revision,c.kind,c.feature,c.names,c.definition,c.created_at,p.revision,p.active
  FROM public.universe_content_revisions c LEFT JOIN public.universe_content_publications p ON p.content_id=c.content_id
  WHERE p_after_id IS NULL OR c.content_id>p_after_id OR (c.content_id=p_after_id AND c.revision<p_after_revision)
  ORDER BY c.content_id,c.revision DESC LIMIT least(greatest(p_limit,1),101)
$$;
REVOKE ALL ON FUNCTION public.universe_owner_list(text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.universe_owner_list(text,integer,integer) TO service_role;

CREATE FUNCTION public.universe_owner_import(p_actor uuid, p_entries jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE item jsonb; total integer:=0; affected integer; entry_id text; entry_revision integer;
BEGIN
  IF p_actor IS NULL OR jsonb_typeof(p_entries) IS DISTINCT FROM 'array' OR jsonb_array_length(p_entries) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'invalid_catalog'; END IF;
  PERFORM pg_advisory_xact_lock(897401038);
  FOR item IN SELECT value FROM jsonb_array_elements(p_entries) LOOP
    entry_id:=item->>'id'; entry_revision:=(item->>'revision')::integer;
    INSERT INTO public.universe_content_revisions(content_id,revision,kind,feature,names,definition)
    VALUES(entry_id,entry_revision,item->>'kind',item->>'feature',item->'names',item->'definition') ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected=0 THEN
      IF NOT EXISTS(SELECT 1 FROM public.universe_content_revisions c WHERE c.content_id=entry_id AND c.revision=entry_revision AND c.kind=item->>'kind' AND c.feature=item->>'feature' AND c.names=item->'names' AND c.definition=item->'definition') THEN
        RAISE EXCEPTION 'revision_conflict' USING ERRCODE='23505';
      END IF;
    ELSE
      INSERT INTO public.universe_content_audit(actor_id,action,content_id,revision) VALUES(p_actor,'import',entry_id,entry_revision);
      total:=total+1;
    END IF;
  END LOOP;
  RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.universe_owner_import(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.universe_owner_import(uuid,jsonb) TO service_role;

CREATE FUNCTION public.universe_owner_publication(p_actor uuid,p_action text,p_id text,p_revision integer,p_expected_revision integer,p_expected_active boolean) RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE current_revision integer; current_active boolean; entry_kind text; entry_definition jsonb; quest_id text;
BEGIN
  IF p_actor IS NULL OR p_action IS NULL OR p_action NOT IN ('publish','retire') THEN RAISE EXCEPTION 'invalid_action'; END IF;
  PERFORM pg_advisory_xact_lock(897401038);
  SELECT p.revision,p.active INTO current_revision,current_active FROM public.universe_content_publications p WHERE p.content_id=p_id;
  IF current_revision IS DISTINCT FROM p_expected_revision OR current_active IS DISTINCT FROM p_expected_active THEN
    RAISE EXCEPTION 'publication_conflict' USING ERRCODE='23505';
  END IF;
  SELECT c.kind,c.definition INTO entry_kind,entry_definition FROM public.universe_content_revisions c WHERE c.content_id=p_id AND c.revision=p_revision;
  IF NOT FOUND THEN RAISE EXCEPTION 'revision_missing' USING ERRCODE='22023'; END IF;
  IF p_action='publish' THEN
    IF current_revision=p_revision AND current_active THEN RETURN 0; END IF;
    IF entry_kind IN ('campaign','event') THEN
      FOR quest_id IN SELECT value FROM jsonb_array_elements_text(entry_definition->'questIds') LOOP
        IF NOT EXISTS(SELECT 1 FROM public.universe_content_publications p WHERE p.content_id=quest_id AND p.active) THEN RAISE EXCEPTION 'quest_not_published' USING ERRCODE='23503'; END IF;
      END LOOP;
    END IF;
    INSERT INTO public.universe_content_publications(content_id,revision,active) VALUES(p_id,p_revision,true)
    ON CONFLICT(content_id) DO UPDATE SET revision=EXCLUDED.revision,active=true,changed_at=now();
  ELSE
    IF current_revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'publication_conflict' USING ERRCODE='23505'; END IF;
    IF NOT current_active THEN RETURN 0; END IF;
    IF entry_kind='quest' AND EXISTS(SELECT 1 FROM public.universe_content_publications p JOIN public.universe_content_revisions c ON c.content_id=p.content_id AND c.revision=p.revision WHERE p.active AND c.kind IN ('campaign','event') AND (c.definition->'questIds') ? p_id) THEN
      RAISE EXCEPTION 'quest_in_use' USING ERRCODE='23503';
    END IF;
    UPDATE public.universe_content_publications SET active=false,changed_at=now() WHERE content_id=p_id;
  END IF;
  INSERT INTO public.universe_content_audit(actor_id,action,content_id,revision) VALUES(p_actor,p_action,p_id,p_revision);
  RETURN 1;
END $$;
REVOKE ALL ON FUNCTION public.universe_owner_publication(uuid,text,text,integer,integer,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.universe_owner_publication(uuid,text,text,integer,integer,boolean) TO service_role;
COMMIT;
