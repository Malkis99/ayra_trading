-- Prepared rollback only. NOT automatic. Requires independent review and explicit approval.
-- Only an EMPTY SYNC-03A store can be rolled back: receipts, revisions, tombstones, cursors and the feed are the dedup
-- and anti-resurrection record; dropping a populated store would let an old operation, an old revision or a deleted id
-- come back. After the first command a forward-recovery plan is needed instead.
-- Leaves 0028 (account lifecycle) untouched: its tables, sequences, functions, triggers and rows stay as they are.
BEGIN;
SET LOCAL lock_timeout = '5s';
-- Lock order as 0028's down: the parent auth.users FIRST. Dropping these tables drops their foreign keys to auth.users,
-- which needs a lock on auth.users too; taking it late would deadlock with an account deletion that already holds
-- auth.users and waits for these tables (cascade). A command (receipt FK check) waits here instead and then finds the
-- objects gone. Any lock timeout rolls the whole file back: nothing is dropped.
LOCK TABLE auth.users IN ACCESS EXCLUSIVE MODE; -- [guard:auth-lock]
-- Held through COMMIT/ROLLBACK: no command can start (receipt insert) or finish while the emptiness check runs.
LOCK TABLE sync_internal.command_receipt, sync_internal.entity_revision, sync_internal.account_cursor,
  sync_internal.change_feed IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM sync_internal.command_receipt) OR EXISTS (SELECT 1 FROM sync_internal.entity_revision)
     OR EXISTS (SELECT 1 FROM sync_internal.account_cursor) OR EXISTS (SELECT 1 FROM sync_internal.change_feed) THEN
    RAISE EXCEPTION 'sync03_rollback_requires_empty_store';
  END IF;
END $$;
DROP FUNCTION IF EXISTS sync_internal.require_applied(uuid,bigint,text,text);
DROP FUNCTION IF EXISTS sync_internal.apply_change();
DROP FUNCTION IF EXISTS sync_internal.begin_command(uuid,text,bigint,integer,integer,uuid,text,text,text,text,bigint,jsonb);
-- DROP TABLE removes the tables' triggers; it fires no DELETE/TRUNCATE trigger. Children before the receipt table.
DROP TABLE IF EXISTS sync_internal.change_feed;
DROP TABLE IF EXISTS sync_internal.account_cursor;
DROP FUNCTION IF EXISTS sync_internal.cursor_now(uuid,bigint);
DROP FUNCTION IF EXISTS sync_internal.cas_reason_now(sync_internal.command_receipt);
DROP TABLE IF EXISTS sync_internal.entity_revision;
DROP FUNCTION IF EXISTS sync_internal.receipt_answer(sync_internal.command_receipt,text);
DROP FUNCTION IF EXISTS sync_internal.current_receipt();
DROP TABLE IF EXISTS sync_internal.command_receipt;
DROP FUNCTION IF EXISTS sync_internal.cas_reason(text,bigint,boolean,bigint,boolean);
DROP FUNCTION IF EXISTS sync_internal.verify_command();
DROP FUNCTION IF EXISTS sync_internal.forbid_live_delete();
DROP FUNCTION IF EXISTS sync_internal.change_guard();
DROP FUNCTION IF EXISTS sync_internal.receipt_guard();
DROP FUNCTION IF EXISTS sync_internal.request_canonical(text,text,text,text,bigint,jsonb);
DROP FUNCTION IF EXISTS sync_internal.request_hash(text,text,text,text,bigint,jsonb);
DROP FUNCTION IF EXISTS sync_internal.canonical_json(jsonb,integer);
COMMIT;
