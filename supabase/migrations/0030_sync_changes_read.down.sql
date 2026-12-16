-- Prepared rollback only. NOT automatic. Requires independent review and explicit approval.
-- Removes only the read-only change-feed RPC of 0030. Safe at any time: it owns no data, and receipts, revisions,
-- cursors and the feed of 0029 stay untouched. Clients get "function not found" (the API answers sync_unavailable).
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.sync_changes(text,integer,integer,bigint,bigint,integer);
COMMIT;
