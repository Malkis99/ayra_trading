-- SYNC-03A: the shared request-hash vectors (supabase/tests/sync_request_hash_vectors.json, docs/sync-request-hash-v1.md)
-- against the server implementation. Defines pg_temp.check_hash_vectors(vectors jsonb); the runner passes the file:
--   PGlite: SELECT pg_temp.check_hash_vectors($1::jsonb)        psql: SELECT pg_temp.check_hash_vectors(:'vectors'::jsonb)
-- Valid vectors: exact canonical text and SHA-256. Invalid ones (scope all/server): the exact error; "parse" = the
-- value cannot even be read as jsonb/bigint. Client-only cases (wire forms) are skipped here.
CREATE FUNCTION pg_temp.check_hash_vectors(p jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v jsonb; c text; h text; err text; n_ok integer := 0; n_bad integer := 0;
BEGIN
  IF (p->>'version')::integer IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'ASSERT: vectors version'; END IF;
  FOR v IN SELECT * FROM jsonb_array_elements(p->'valid') LOOP
    c := sync_internal.request_canonical(v->>'domain', v->>'kind', v->>'entityId', v->>'action',
      (v->>'expectedRevision')::bigint, (v->>'intent')::jsonb);
    h := sync_internal.request_hash(v->>'domain', v->>'kind', v->>'entityId', v->>'action',
      (v->>'expectedRevision')::bigint, (v->>'intent')::jsonb);
    IF c IS DISTINCT FROM v->>'canonical' THEN
      RAISE EXCEPTION 'ASSERT: canonical of "%": got % expected %', v->>'name', c, v->>'canonical';
    END IF;
    IF h IS DISTINCT FROM v->>'sha256' THEN RAISE EXCEPTION 'ASSERT: hash of "%": got % expected %', v->>'name', h, v->>'sha256'; END IF;
    n_ok := n_ok + 1;
  END LOOP;
  FOR v IN SELECT * FROM jsonb_array_elements(p->'invalid') WHERE value->>'scope' IN ('all','server') LOOP
    err := NULL;
    BEGIN
      PERFORM sync_internal.request_hash(v->>'domain', v->>'kind', v->>'entityId', v->>'action',
        (v->>'expectedRevision')::bigint, (v->>'intent')::jsonb);
    EXCEPTION WHEN OTHERS THEN err := CASE WHEN SQLERRM LIKE 'sync\_%' THEN SQLERRM ELSE 'parse' END;
    END;
    IF err IS DISTINCT FROM v->>'error' THEN
      RAISE EXCEPTION 'ASSERT: invalid "%": got % expected %', v->>'name', err, v->>'error';
    END IF;
    n_bad := n_bad + 1;
  END LOOP;
  -- the size limit (PLACEHOLDER 65536 bytes) and the hash of equal intents with different key order / whitespace
  BEGIN
    PERFORM sync_internal.request_hash('probe','probe.write','n1','create',NULL, jsonb_build_object('s', repeat('x', 65536)));
    RAISE EXCEPTION 'ASSERT: oversized intent accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'sync_hash_too_large' THEN RAISE; END IF;
  END;
  IF sync_internal.request_hash('probe','probe.write','n1','create',NULL,'{"a":1,"b":[1,2]}')
     IS DISTINCT FROM sync_internal.request_hash('probe','probe.write','n1','create',NULL,'{ "b" : [1,2], "a":1 }') THEN
    RAISE EXCEPTION 'ASSERT: key order and whitespace changed the hash';
  END IF;
  IF sync_internal.request_hash('probe','probe.write','n1','create',NULL,'{"b":[1,2]}')
     = sync_internal.request_hash('probe','probe.write','n1','create',NULL,'{"b":[2,1]}') THEN
    RAISE EXCEPTION 'ASSERT: array order ignored';
  END IF;
  RETURN pg_catalog.format('hash vectors: %s valid, %s invalid', n_ok, n_bad);
END $$;

-- JS ↔ PostgreSQL parity of the number rule (scripts/sync-number-parity.mjs prints the pairs): for each wire text a
-- compliant client sends (JSON.stringify of the value it hashed), the server's decision on the EXACT value equals the
-- client's (Number.isSafeInteger, canonical String(value)).
CREATE OR REPLACE FUNCTION pg_temp.check_number_parity(p jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE pair jsonb; got text; n integer := 0;
BEGIN
  FOR pair IN SELECT * FROM jsonb_array_elements(p) LOOP
    BEGIN
      got := sync_internal.canonical_json((pair->>0)::jsonb, 1);
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM <> 'sync_hash_number_unsupported' THEN RAISE EXCEPTION 'ASSERT: % failed with %', pair->>0, SQLERRM; END IF;
      got := 'REJECT';
    END;
    IF got IS DISTINCT FROM pair->>1 THEN RAISE EXCEPTION 'ASSERT: % → server % / client %', pair->>0, got, pair->>1; END IF;
    n := n + 1;
  END LOOP;
  RETURN pg_catalog.format('number parity: %s values agree', n);
END $$;
