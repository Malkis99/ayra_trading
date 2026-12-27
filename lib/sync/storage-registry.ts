/** Inventory of current stores, NOT an upload allowlist. New/unknown stores fail closed. */
import { isDeviceKey } from "@/lib/storage/device-keys";
import type { SyncDomain } from "./registry";
export interface StorageContract {
  readonly domain: SyncDomain;
  readonly handling: "split-by-field" | "domain-adapter" | "legacy-archive" | "transport-only" | "device-only" | "private-never-upload";
  readonly owner: "space" | "device" | "space-record";
}
const entry = (domain: SyncDomain, handling: StorageContract["handling"], owner: StorageContract["owner"] = "space"): StorageContract => Object.freeze({ domain, handling, owner });
const journal = entry("journal", "domain-adapter");
const market = entry("market", "domain-adapter");
const transport = entry("device", "transport-only");
const device = entry("device", "device-only");
const privateData = entry("device", "private-never-upload", "device");
export const STORAGE_CONTRACTS: Readonly<Record<string, StorageContract>> = Object.freeze({
  ayra_demo_v1: entry("profile", "split-by-field"),
  ayra_demo_v1_backup_q1: entry("legacy", "legacy-archive"),
  ayra_trade_draft: journal, // Draft only: never a saved trade or reward source.
  ayra_awakening_finale_played: device,
  ayra_week_trophies_seen: entry("preferences", "domain-adapter"),
  ayra_journal_trade_columns_v1: entry("preferences", "domain-adapter"),
  ayra_journal_trade_view_v1: entry("preferences", "domain-adapter"),
  ayra_journal_v1: journal, ayra_import_batches: journal, ayra_import_mappings: journal,
  ayra_journal_unit: device, ayra_journal_last_account: device, ayra_journal_last_instrument: device,
  ayra_journal_kpi_period: device, ayra_journal_density: device, ayra_prop_toasts_v1: device,
  ayra_journal_setup_seen: device, ayra_profile_choice: device,
  ayra_profile_display_v1: entry("preferences", "domain-adapter"),
  // the companion's look, window, reminders, calendar entries and marks (docs/companion-02.md): the account's own
  // preferences, kept in its space. Sent by lib/companion/cloud-sync.ts (docs/companion-09.md); the day plan is Journal data
  ayra_companion_v1: entry("preferences", "domain-adapter"), ayra_companion_state_v1: entry("preferences", "domain-adapter"), ayra_companion_desk_v1: entry("preferences", "domain-adapter"), ayra_companion_sync_v1: transport,
  ayra_social_v1: entry("legacy", "legacy-archive"),
  ayra_economy_mode: transport, ayra_migration_install: transport, ayra_migration_upload: transport,
  ayra_migration_snapshot: entry("legacy", "legacy-archive"),
  ayra_sync_mode: device, ayra_sync_state: transport, ayra_sync_outbox: transport,
  ayra_sync_lease: transport, ayra_sync_base: transport, ayra_sync_revisions: transport, ayra_sync_conflicts: transport,
  ayra_journal_cloud_cursor: transport, ayra_sync_device_id: transport,
  ayra_attachments_in_cloud: transport, ayra_attachments_paused: transport, ayra_attachments_cleanup_day: transport,
  ayra_market_watchlist: market, ayra_market_chart: entry("market", "split-by-field"),
  ayra_market_chart_view: market, ayra_market_notes: market, ayra_market_calendar: market,
  ayra_market_sessions: market, ayra_market_killzones: entry("legacy", "legacy-archive"),
  ayra_market_cloud_joined: transport, ayra_market_priority_signal: transport,
  ayra_tz_sync: transport, ayra_locale_sync: transport,
  ayra_storage_schema_version: entry("device", "device-only", "device"),
  ayra_registration_draft: privateData,
});
export function localKeyContract(key: string): StorageContract | null {
  if (Object.prototype.hasOwnProperty.call(STORAGE_CONTRACTS, key)) return STORAGE_CONTRACTS[key];
  if (isDeviceKey(key)) return privateData;
  // UI view state is never account progress, even when its key names an account.
  if (key.startsWith("ayra.profile.scroll.v1:") || key.startsWith("ayra.profile.statistics.v1:")) return device;
  return null;
}
/** Shared databases are classified PER STORE/RECORD; never export an entire database. */
export const DATABASE_CONTRACTS = Object.freeze({
  "ayra-plan-drafts": Object.freeze({ drafts: entry("journal", "domain-adapter", "space-record") }),
  ayra_attachments_v1: Object.freeze({ attachments: journal }),
  ayra_market_focus_v1: Object.freeze({ entries: entry("market", "domain-adapter", "space-record"), preferences: entry("market", "domain-adapter", "space-record"), spaces: entry("device", "transport-only", "space-record") }),
  ayra_watchlist_priorities_v1: Object.freeze({ accounts: entry("market", "split-by-field", "space-record") }),
  "ayra-journal-risk-v1": Object.freeze({ spaces: entry("legacy", "legacy-archive", "space-record") }),
  ayra_game_sync: Object.freeze({ commits: entry("device", "transport-only", "space-record") }),
  ayra_space_fence: Object.freeze({ spaces: entry("device", "transport-only", "space-record"), records: entry("device", "split-by-field", "space-record") }),
  // SYNC-04 local sync store (lib/sync/local): owner/epoch-keyed sync transport, never uploaded as user state
  ayra_sync_v1: Object.freeze({
    accounts: entry("device", "transport-only", "space-record"), entities: entry("device", "transport-only", "space-record"),
    outbox: entry("device", "transport-only", "space-record"), receipts: entry("device", "transport-only", "space-record"),
    cursors: entry("device", "transport-only", "space-record"), quarantine: entry("device", "transport-only", "space-record"),
    // SYNC-05 delivery lease (schema v2): device-local coordination of this browser's tabs, never synced
    leases: entry("device", "transport-only", "space-record"),
  }),
});
export const FENCED_RECORD_CONTRACTS = Object.freeze({
  "academy-progress": entry("academy", "domain-adapter", "space-record"),
  "academy-progress-backups": entry("legacy", "legacy-archive", "space-record"),
});


/** Canonical logical DB name only; physical owner-prefixed names are resolved by existing scoped adapters. */
export function databaseStoreContract(name: string, store: string, recordName?: string): StorageContract | null {
  if (!Object.prototype.hasOwnProperty.call(DATABASE_CONTRACTS, name)) return null;
  const database = DATABASE_CONTRACTS[name as keyof typeof DATABASE_CONTRACTS] as Readonly<Record<string, StorageContract>>;
  if (!Object.prototype.hasOwnProperty.call(database, store)) return null;
  if (name === "ayra_space_fence" && store === "records") {
    if (!recordName || !Object.prototype.hasOwnProperty.call(FENCED_RECORD_CONTRACTS, recordName)) return null;
    return FENCED_RECORD_CONTRACTS[recordName as keyof typeof FENCED_RECORD_CONTRACTS];
  }
  return database[store];
}
