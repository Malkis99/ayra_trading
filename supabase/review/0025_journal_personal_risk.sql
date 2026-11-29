-- J2.2-B REVIEW ONLY. Not in supabase/migrations; no automatic production application.
-- Requires existing auth.users/auth.uid(), user_features.cloud_sync, journal_accounts/journal_trades.
BEGIN;
CREATE SCHEMA risk_internal;
REVOKE ALL ON SCHEMA risk_internal FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE risk_internal.heads (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE risk_internal.objects (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('catalog','system','version','assignment','receipt','day')),
  id text NOT NULL CHECK (length(id)>0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND data ? 'id' AND data->>'id'=id AND octet_length(data::text)<=262144),
  revision bigint NOT NULL CHECK (revision>0),
  PRIMARY KEY(user_id,kind,id)
);
CREATE TABLE risk_internal.operations (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  request jsonb NOT NULL CHECK (jsonb_typeof(request)='array'),
  revision bigint NOT NULL CHECK (revision>0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(user_id,operation_id)
);
ALTER TABLE risk_internal.heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE risk_internal.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE risk_internal.operations ENABLE ROW LEVEL SECURITY;
-- No direct client table privileges/policies. Only the checked RPCs below can access own data.
REVOKE ALL ON ALL TABLES IN SCHEMA risk_internal FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.journal_risk_read()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u uuid := auth.uid(); result jsonb;
BEGIN
  IF u IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_features WHERE user_id=u AND cloud_sync IS TRUE) THEN
    RAISE EXCEPTION 'risk_cloud_disabled' USING ERRCODE='42501';
  END IF;
  -- One statement/MVCC snapshot for both head and records. No side effects on an empty account.
  SELECT jsonb_build_object('revision',COALESCE((SELECT revision FROM risk_internal.heads WHERE user_id=u),0),
    'objects',COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',kind,'id',id,'data',data) ORDER BY kind,id) FROM risk_internal.objects WHERE user_id=u),'[]'::jsonb)) INTO result;
  RETURN result;
END $$;

CREATE FUNCTION public.journal_risk_cas(p_expected_revision bigint,p_operation_id uuid,p_changes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u uuid := auth.uid(); current_revision bigint; previous risk_internal.operations%ROWTYPE;
  item jsonb; old_data jsonb; k text; object_id text; document jsonb;
BEGIN
  IF u IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_features WHERE user_id=u AND cloud_sync IS TRUE) THEN
    RAISE EXCEPTION 'risk_cloud_disabled' USING ERRCODE='42501';
  END IF;
  IF p_operation_id IS NULL OR p_expected_revision IS NULL OR p_expected_revision<0 OR p_changes IS NULL OR jsonb_typeof(p_changes)<>'array' THEN
    RAISE EXCEPTION 'risk_invalid' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_changes) e GROUP BY e->>'kind',e->>'id' HAVING count(*)>1) THEN
    RAISE EXCEPTION 'risk_duplicate_object' USING ERRCODE='22023';
  END IF;
  INSERT INTO risk_internal.heads(user_id) VALUES(u) ON CONFLICT DO NOTHING;
  SELECT revision INTO current_revision FROM risk_internal.heads WHERE user_id=u FOR UPDATE;
  -- Recheck under the same lock: simultaneous retries cannot apply twice.
  SELECT * INTO previous FROM risk_internal.operations WHERE user_id=u AND operation_id=p_operation_id;
  IF FOUND THEN
    IF previous.request IS DISTINCT FROM p_changes THEN RAISE EXCEPTION 'risk_operation_mismatch' USING ERRCODE='22023'; END IF;
    RETURN jsonb_build_object('status','applied','operationRevision',previous.revision,'revision',current_revision);
  END IF;
  IF current_revision<>p_expected_revision THEN
    RETURN jsonb_build_object('status','conflict','revision',current_revision);
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
    k:=item->>'kind'; object_id:=item->>'id'; document:=item->'data';
    IF k IS NULL OR k NOT IN ('catalog','system','version','assignment','receipt','day') OR object_id IS NULL OR length(object_id)=0 OR document IS NULL OR jsonb_typeof(document)<>'object' OR document->>'id' IS DISTINCT FROM object_id OR octet_length(document::text)>262144 THEN
      RAISE EXCEPTION 'risk_invalid_object' USING ERRCODE='22023';
    END IF;
    IF k='catalog' AND (object_id<>'catalog' OR document->>'schemaVersion' IS DISTINCT FROM '1') THEN RAISE EXCEPTION 'risk_unsupported_schema' USING ERRCODE='22023'; END IF;
    SELECT data INTO old_data FROM risk_internal.objects WHERE user_id=u AND kind=k AND id=object_id;
    IF FOUND AND k IN ('version','assignment','receipt','day') AND old_data IS DISTINCT FROM document THEN
      RAISE EXCEPTION 'risk_history_immutable' USING ERRCODE='22023';
    END IF;
    IF k IN ('assignment','receipt','day') AND NOT EXISTS (SELECT 1 FROM public.journal_accounts WHERE user_id=u AND id=document->>'accountId' AND data->>'deletedAt' IS NULL) THEN
      RAISE EXCEPTION 'risk_account_missing' USING ERRCODE='23503';
    END IF;
    IF k='receipt' AND NOT EXISTS (SELECT 1 FROM public.journal_trades WHERE user_id=u AND id=document->>'tradeId' AND data->>'accountId'=document->>'accountId' AND data->>'deletedAt' IS NULL) THEN
      RAISE EXCEPTION 'risk_trade_missing' USING ERRCODE='23503';
    END IF;
    INSERT INTO risk_internal.objects(user_id,kind,id,data,revision) VALUES(u,k,object_id,document,current_revision+1)
    ON CONFLICT(user_id,kind,id) DO UPDATE SET data=EXCLUDED.data,revision=EXCLUDED.revision;
  END LOOP;
  -- Validate references after the whole delta: object ordering is not an input dependency.
  IF EXISTS (SELECT 1 FROM risk_internal.objects v WHERE v.user_id=u AND v.kind='version' AND NOT EXISTS (
    SELECT 1 FROM risk_internal.objects s WHERE s.user_id=u AND s.kind='system' AND s.id=v.data->>'systemId')) THEN
    RAISE EXCEPTION 'risk_system_missing' USING ERRCODE='23503';
  END IF;
  IF EXISTS (SELECT 1 FROM risk_internal.objects a WHERE a.user_id=u AND a.kind='assignment' AND a.data->>'versionId' IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM risk_internal.objects v WHERE v.user_id=u AND v.kind='version' AND v.id=a.data->>'versionId' AND v.data->>'systemId'=a.data->>'systemId')) THEN
    RAISE EXCEPTION 'risk_version_missing' USING ERRCODE='23503';
  END IF;
  IF EXISTS (SELECT 1 FROM risk_internal.objects r WHERE r.user_id=u AND r.kind IN ('receipt','day') AND NOT EXISTS (
    SELECT 1 FROM risk_internal.objects a WHERE a.user_id=u AND a.kind='assignment' AND a.id=r.data->>'assignmentId' AND a.data->>'accountId'=r.data->>'accountId' AND a.data->>'versionId'=r.data->>'versionId')) THEN
    RAISE EXCEPTION 'risk_assignment_missing' USING ERRCODE='23503';
  END IF;
  IF EXISTS (SELECT 1 FROM risk_internal.objects r WHERE r.user_id=u AND r.kind='receipt'
    AND r.data#>>'{inputs,dayLimits,id}' IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM risk_internal.objects d WHERE d.user_id=u AND d.kind='day'
      AND d.id=r.data#>>'{inputs,dayLimits,id}' AND d.data=r.data#>'{inputs,dayLimits}')) THEN
    RAISE EXCEPTION 'risk_day_missing' USING ERRCODE='23503';
  END IF;
  INSERT INTO risk_internal.operations(user_id,operation_id,request,revision) VALUES(u,p_operation_id,p_changes,current_revision+1);
  UPDATE risk_internal.heads SET revision=current_revision+1,updated_at=clock_timestamp() WHERE user_id=u;
  RETURN jsonb_build_object('status','applied','operationRevision',current_revision+1,'revision',current_revision+1);
END $$;
REVOKE ALL ON FUNCTION public.journal_risk_read() FROM PUBLIC,anon,service_role;
REVOKE ALL ON FUNCTION public.journal_risk_cas(bigint,uuid,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.journal_risk_read() TO authenticated;
GRANT EXECUTE ON FUNCTION public.journal_risk_cas(bigint,uuid,jsonb) TO authenticated;
COMMIT;
