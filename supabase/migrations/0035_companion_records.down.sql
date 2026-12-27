-- Rollback of 0035. The records stay on the devices; the cloud copy is deleted, so it needs separate owner approval.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS public.companion_records;
DROP FUNCTION IF EXISTS public.companion_record_before_write();
COMMIT;
