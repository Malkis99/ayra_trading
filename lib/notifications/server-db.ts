import type { SupabaseClient } from "@supabase/supabase-js";
import type { NotificationRow, Recipient, UpcomingDb, UpcomingEvent } from "./market-upcoming";
import type { NotificationPreference, NotificationSettings } from "./types";

/**
 * The producers' database access with the service role (server only: called by the collector route). Notifications are
 * written only here — browsers have no INSERT on `notifications` (0011), so a payload cannot be forged by a client.
 */
const PAGE = 1000;
type DbError = { message: string; code?: string };
const check = (error: DbError | null, what: string) => {
  if (error) throw Object.assign(new Error(`${what}: ${error.message}`), { code: error.code });
};
// 0023 refuses any row of an account being deleted with this message (the same code as a missing grant, which must fail)
const deleting = (e: DbError | null) => e?.code === "42501" && e.message.includes("account_deletion_in_progress");

async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: DbError | null }>, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    check(error, what);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export function supabaseUpcomingDb(db: SupabaseClient): UpcomingDb {
  const insert = (rows: NotificationRow[]) => db.from("notifications")
    .upsert(rows, { onConflict: "user_id,event_key,type_code", ignoreDuplicates: true }).select("id");
  /** New rows only; a batch refused for an account being deleted is split until that account's rows are left out. */
  async function insertNew(rows: NotificationRow[]): Promise<number> {
    if (!rows.length) return 0;
    const { data, error } = await insert(rows);
    if (!error) return data?.length ?? 0;
    if (!deleting(error)) check(error, "notifications");
    if (rows.length === 1) return 0;
    const half = Math.ceil(rows.length / 2);
    return (await insertNew(rows.slice(0, half))) + (await insertNew(rows.slice(half)));
  }
  return {
    async upcomingEvents(fromIso, toIso) {
      const { data, error } = await db.from("market_events")
        .select("id,source,code,title,starts_at,importance,status,time_tbd,hidden,schedule_meta")
        .eq("importance", 3).eq("hidden", false).eq("status", "scheduled").eq("time_tbd", false)
        .gte("starts_at", fromIso).lte("starts_at", toIso).order("starts_at").order("id").limit(50);
      check(error, "upcoming events");
      return (data ?? []) as UpcomingEvent[];
    },
    async recipients(type) {
      // every account with a profile (a guest has none, so no inbox); an account being deleted is refused at insert (0023)
      const profiles = await all<{ id: string }>((a, b) => db.from("profiles").select("id").order("id").range(a, b), "profiles");
      const settings = await all<NotificationSettings & { user_id: string }>((a, b) => db.from("notification_settings")
        .select("user_id,all_disabled,quiet_enabled,quiet_start,quiet_end,timezone,min_importance,instrument_ids").order("user_id").range(a, b), "notification settings");
      const prefs = await all<NotificationPreference & { user_id: string }>((a, b) => db.from("notification_preferences")
        .select("user_id,type_code,channel_code,enabled").eq("type_code", type).order("user_id").order("channel_code").range(a, b), "notification preferences");
      const settingsOf = new Map(settings.map(({ user_id, ...s }) => [user_id, { ...s, quiet_start: s.quiet_start.slice(0, 5), quiet_end: s.quiet_end.slice(0, 5) }]));
      const prefsOf = new Map<string, NotificationPreference[]>();
      for (const { user_id, ...p } of prefs) prefsOf.set(user_id, [...(prefsOf.get(user_id) ?? []), p]);
      return profiles.map((p): Recipient => ({ user_id: p.id, settings: settingsOf.get(p.id) ?? null, preferences: prefsOf.get(p.id) ?? [] }));
    },
    insertNew,
  };
}
