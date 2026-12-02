import { describe, expect, it } from "vitest";
import { produceUpcoming, upcomingKey, UPCOMING_HREF, UPCOMING_MAX_EVENTS, type NotificationRow, type Recipient, type UpcomingDb, type UpcomingEvent } from "./market-upcoming";
import { supabaseUpcomingDb } from "./server-db";
import { defaultSettings, type NotificationSettings } from "./types";
import { collectFeeds, type Fetcher } from "@/lib/market/feeds/collect";
import { memoryFeedsDb } from "@/lib/market/feeds/memory-db";
import type { SupabaseClient } from "@supabase/supabase-js";

const NOW = Date.UTC(2026, 11, 10, 13, 5); // 13:05 UTC: CPI at 13:30 UTC (08:30 ET)
const min = (m: number) => new Date(NOW + m * 60_000).toISOString();
const ev = (over: Partial<UpcomingEvent> = {}): UpcomingEvent => ({
  id: "bls:us_cpi:2026-12-10", source: "bls", code: "us_cpi", title: "Consumer Price Index", starts_at: min(25),
  importance: 3, status: "scheduled", time_tbd: false, hidden: false, schedule_meta: { sequence: 0 }, ...over,
});
const user = (id: string, settings: Partial<NotificationSettings> | null = null, preferences: Recipient["preferences"] = []): Recipient =>
  ({ user_id: id, settings: settings && { ...defaultSettings(), ...settings }, preferences });

/** The inbox as the database keeps it: UNIQUE (user_id, event_key, type_code), insert-only for the producer. */
function memory(events: UpcomingEvent[], recipients: Recipient[]) {
  const inbox = new Map<string, NotificationRow & { read_at: string | null }>();
  const db: UpcomingDb = {
    async upcomingEvents(from, to) {
      // the same server-side filter as the Supabase query; the producer re-checks everything itself
      return events.filter((e) => e.importance === 3 && !e.hidden && e.status === "scheduled" && !e.time_tbd && e.starts_at >= from && e.starts_at <= to);
    },
    async recipients() { return recipients; },
    async insertNew(rows) {
      let n = 0;
      for (const r of rows) {
        const k = `${r.user_id}|${r.event_key}|${r.type_code}`;
        if (!inbox.has(k)) { inbox.set(k, { ...r, read_at: null }); n++; }
      }
      return n;
    },
  };
  return { db, inbox, events };
}

describe("NOTIF-02A: upcoming important events", () => {
  it("one event → one notification per account; a re-run (or a parallel one) adds nothing", async () => {
    const m = memory([ev()], [user("a"), user("b")]);
    expect(await produceUpcoming(m.db, NOW)).toEqual({ items: 2, issues: [] });
    expect(await produceUpcoming(m.db, NOW + 60_000)).toEqual({ items: 0, issues: [] });
    const [r1, r2] = await Promise.all([produceUpcoming(m.db, NOW + 120_000), produceUpcoming(m.db, NOW + 120_000)]);
    expect(r1.items + r2.items).toBe(0);
    expect([...m.inbox.values()]).toEqual(["a", "b"].map((u) => expect.objectContaining({
      user_id: u, type_code: "market_upcoming", event_key: "upcoming:bls:us_cpi:2026-12-10@2026-12-10T13:30:00.000Z", href: UPCOMING_HREF,
      payload: { subject: "Consumer Price Index", code: "us_cpi", starts_at: "2026-12-10T13:30:00.000Z", source: "bls" },
    })));
  });

  it("the read state of a notification survives the next runs", async () => {
    const m = memory([ev()], [user("a")]);
    await produceUpcoming(m.db, NOW);
    const row = [...m.inbox.values()][0];
    row.read_at = "2026-12-10T13:06:00.000Z";
    await produceUpcoming(m.db, NOW + 120_000);
    expect(m.inbox.size).toBe(1);
    expect(row.read_at).toBe("2026-12-10T13:06:00.000Z");
  });

  it("only inside the window: nothing for a later event, a started one, one about to start, or past days (no backfill)", async () => {
    const events = [ev({ id: "bls:a:1", starts_at: min(45) }), ev({ id: "bls:b:1", starts_at: min(-5) }), ev({ id: "bls:c:1", starts_at: min(1) }),
      ev({ id: "bls:d:1", starts_at: new Date(NOW - 3 * 86400_000).toISOString() })];
    const m = memory(events, [user("a")]);
    expect((await produceUpcoming(m.db, NOW)).items).toBe(0);
    // the collector was down and is back after the event started: the missed notice is never sent afterwards
    expect((await produceUpcoming(m.db, NOW + 50 * 60_000)).items).toBe(0);
    // the 45-minute one enters the window later, once
    expect((await produceUpcoming(m.db, NOW + 20 * 60_000)).items).toBe(1);
    expect([...m.inbox.values()].map((r) => r.event_key)).toEqual([upcomingKey(events[0])]);
  });

  it("a rescheduled event is announced for its new time once; the old time is not announced again", async () => {
    const m = memory([ev()], [user("a")]);
    await produceUpcoming(m.db, NOW);
    m.events[0] = ev({ starts_at: min(28), schedule_meta: { sequence: 1 } });
    await produceUpcoming(m.db, NOW + 60_000);
    await produceUpcoming(m.db, NOW + 120_000);
    expect([...m.inbox.values()].map((r) => r.payload.starts_at)).toEqual(["2026-12-10T13:30:00.000Z", "2026-12-10T13:33:00.000Z"]);
    // moved to another day: nothing now
    const later = memory([ev({ starts_at: new Date(NOW + 86400_000).toISOString() })], [user("a")]);
    expect((await produceUpcoming(later.db, NOW)).items).toBe(0);
  });

  it("cancelled, hidden, time to be announced, not important or already released: nothing", async () => {
    const m = memory([ev({ id: "bls:a:1", status: "cancelled" }), ev({ id: "bea:b:1", schedule_meta: { cancelled: true } }), ev({ id: "bls:c:1", hidden: true }),
      ev({ id: "bls:d:1", time_tbd: true }), ev({ id: "bls:e:1", importance: 2 }), ev({ id: "bls:f:1", status: "released" })], [user("a")]);
    expect(await produceUpcoming(m.db, NOW)).toEqual({ items: 0, issues: [] });
    // the producer does not rely on the query alone: a row slipping through the filter is still refused
    const loose: UpcomingDb = { ...m.db, upcomingEvents: async () => [ev({ schedule_meta: { cancelled: true } }), ev({ status: "released" }), ev({ importance: 2 }), ev({ id: "not an id" }), ev({ title: " " })] };
    expect((await produceUpcoming(loose, NOW)).items).toBe(0);
  });

  it("a published figure or a changed «previous» never makes an upcoming notice, nor carries a value", async () => {
    const m = memory([ev()], [user("a")]);
    await produceUpcoming(m.db, NOW);
    m.events[0] = ev({ status: "released" });
    expect((await produceUpcoming(m.db, NOW + 60_000)).items).toBe(0);
    expect(Object.keys([...m.inbox.values()][0].payload).sort()).toEqual(["code", "source", "starts_at", "subject"]);
  });

  it("settings: the master switch and the type's switch stop it for that account only; importance, instruments and quiet hours do not", async () => {
    const off = { type_code: "market_upcoming" as const, channel_code: "site" as const, enabled: false };
    const m = memory([ev()], [
      user("master-off", { all_disabled: true }),
      user("type-off", null, [off]),
      user("high-only", { min_importance: 3 }),
      user("instruments", { instrument_ids: ["eurusd"] }),
      // quiet hours fill the inbox (external delivery is what they hold back); New York at 08:05, inside 22:00–09:00
      user("quiet", { quiet_enabled: true, quiet_start: "22:00", quiet_end: "09:00", timezone: "America/New_York" }),
      user("defaults"),
    ]);
    await produceUpcoming(m.db, NOW);
    expect([...m.inbox.values()].map((r) => r.user_id).sort()).toEqual(["defaults", "high-only", "instruments", "quiet"]);
  });

  it("quiet hours across a DST change still fill the inbox (America/New_York, 1 November 2026)", async () => {
    const at = Date.UTC(2026, 10, 1, 5, 40); // 01:40 EDT→EST night
    const m = memory([ev({ id: "fed:x:1", starts_at: new Date(at + 20 * 60_000).toISOString() })],
      [user("quiet", { quiet_enabled: true, quiet_start: "23:00", quiet_end: "07:00", timezone: "America/New_York" })]);
    expect((await produceUpcoming(m.db, at)).items).toBe(1);
  });

  it("a flood of «important» events in one window is a data problem: nothing is sent, the run says why", async () => {
    const many = Array.from({ length: UPCOMING_MAX_EVENTS + 1 }, (_, i) => ev({ id: `bls:x${i}:1` }));
    const m = memory(many, [user("a")]);
    const out = await produceUpcoming(m.db, NOW);
    expect(out.items).toBe(0);
    expect(out.issues[0]).toMatch(/nothing sent/);
  });

  it("no account (a guest has none) and no event: no write at all", async () => {
    let writes = 0;
    const m = memory([], []);
    const db = { ...m.db, insertNew: async (rows: NotificationRow[]) => { writes += rows.length; return 0; } };
    await produceUpcoming(db, NOW);
    const noUsers = memory([ev()], []);
    await produceUpcoming({ ...noUsers.db, insertNew: db.insertNew }, NOW);
    expect(writes).toBe(0);
  });
});

describe("NOTIF-02A inside the collector", () => {
  const failing: Fetcher = async (url) => {
    if (url.includes("bls")) return { ok: false, status: 429, headers: { get: () => "60" }, text: async () => "" };
    if (url.includes("federalreserve")) return { ok: false, status: 403, text: async () => "" };
    throw new Error("timeout");
  };

  it("sources failing with 403 / 429 / timeouts do not stop the notifications; each has its own log entry", async () => {
    const { db } = memoryFeedsDb();
    const m = memory([ev()], [user("a")]);
    const { results } = await collectFeeds({ scope: "news", now: NOW, fetch: failing, db, upcoming: m.db });
    expect(results.find((r) => r.source === "notify-upcoming")).toEqual({ source: "notify-upcoming", ok: true, items: 1, error: null });
    expect(results.filter((r) => r.source !== "notify-upcoming").some((r) => !r.ok)).toBe(true);
  });

  it("a failing producer stops nothing else; off (no producer) there is no entry at all", async () => {
    const broken: UpcomingDb = { upcomingEvents: async () => { throw new Error("upcoming events: relation missing"); }, recipients: async () => [], insertNew: async () => 0 };
    const a = memoryFeedsDb();
    const on = await collectFeeds({ scope: "news", now: NOW, fetch: failing, db: a.db, upcoming: broken });
    expect(on.results.find((r) => r.source === "notify-upcoming")).toMatchObject({ ok: false, error: "upcoming events: relation missing" });
    const b = memoryFeedsDb();
    const off = await collectFeeds({ scope: "news", now: NOW, fetch: failing, db: b.db });
    expect(off.results.some((r) => r.source === "notify-upcoming")).toBe(false);
    expect(on.results.filter((r) => r.source !== "notify-upcoming").map((r) => r.source)).toEqual(off.results.map((r) => r.source));
  });
});

/** A tiny stand-in of the Supabase query builder: enough for the producer's queries (filters, paging, upsert). */
function fakeSupabase(tables: Record<string, Record<string, unknown>[]>, opts: { refuse?: (row: Record<string, unknown>) => { code: string; message: string } | null; missing?: string[] } = {}) {
  const inserted: Record<string, unknown>[] = [];
  const keys = new Set<string>();
  const client = {
    from(table: string) {
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      let range: [number, number] | null = null;
      let upsert: Record<string, unknown>[] | null = null;
      const q = {
        select: () => q, order: () => q, limit: () => q,
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
        gte: (c: string, v: string) => { filters.push((r) => String(r[c]) >= v); return q; },
        lte: (c: string, v: string) => { filters.push((r) => String(r[c]) <= v); return q; },
        range: (a: number, b: number) => { range = [a, b]; return q; },
        upsert: (rows: Record<string, unknown>[]) => { upsert = rows; return q; },
        then(resolve: (v: { data: unknown[] | null; error: { code: string; message: string } | null }) => void) {
          if (opts.missing?.includes(table)) return resolve({ data: null, error: { code: "PGRST205", message: "missing" } });
          if (upsert) {
            for (const row of upsert) { const e = opts.refuse?.(row); if (e) return resolve({ data: null, error: e }); }
            const fresh = upsert.filter((r) => { const k = `${r.user_id}|${r.event_key}|${r.type_code}`; if (keys.has(k)) return false; keys.add(k); return true; });
            inserted.push(...fresh);
            return resolve({ data: fresh.map((_, i) => ({ id: String(i) })), error: null });
          }
          let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          if (range) rows = rows.slice(range[0], range[1] + 1);
          resolve({ data: rows, error: null });
        },
      };
      return q;
    },
  };
  return { client: client as unknown as SupabaseClient, inserted };
}

describe("NOTIF-02A server database access", () => {
  const settingsRow = (user_id: string, over: Partial<NotificationSettings> = {}) => ({ user_id, ...defaultSettings(), quiet_start: "22:00:00", quiet_end: "08:00:00", ...over });

  it("recipients: every profile (a guest has none), with its settings and the type's preferences", async () => {
    const { client } = fakeSupabase({
      profiles: [{ id: "a" }, { id: "b" }],
      notification_settings: [settingsRow("b", { all_disabled: true })],
      notification_preferences: [{ user_id: "a", type_code: "market_upcoming", channel_code: "site", enabled: false }, { user_id: "a", type_code: "market_actual", channel_code: "site", enabled: true }],
    });
    const r = await supabaseUpcomingDb(client).recipients("market_upcoming");
    expect(r).toEqual([
      { user_id: "a", settings: null, preferences: [{ type_code: "market_upcoming", channel_code: "site", enabled: false }] },
      { user_id: "b", settings: { ...defaultSettings(), all_disabled: true }, preferences: [] },
    ]);
  });

  it("an account being deleted (0023 refuses the whole statement) loses only its rows; the batch is split, the others get theirs", async () => {
    const { client, inserted } = fakeSupabase({}, { refuse: (row) => row.user_id === "gone" ? { code: "42501", message: "account_deletion_in_progress" } : null });
    const rows = ["a", "gone", "b", "c", "d"].map((u) => ({ user_id: u, event_key: "k", type_code: "market_upcoming", payload: { subject: "s", starts_at: min(20), source: "bls" }, href: UPCOMING_HREF }));
    expect(await supabaseUpcomingDb(client).insertNew(rows)).toBe(4);
    expect(inserted.map((r) => r.user_id)).toEqual(["a", "b", "c", "d"]);
  });

  it("a missing grant (42501 without the deletion message) or a missing table fails the run instead of passing silently", async () => {
    const denied = fakeSupabase({}, { refuse: () => ({ code: "42501", message: "permission denied for table notifications" }) });
    const row = { user_id: "a", event_key: "k", type_code: "market_upcoming", payload: { subject: "s", starts_at: min(20), source: "bls" }, href: UPCOMING_HREF };
    await expect(supabaseUpcomingDb(denied.client).insertNew([row])).rejects.toThrow(/permission denied/);
    const missing = fakeSupabase({}, { missing: ["notifications"] });
    await expect(supabaseUpcomingDb(missing.client).insertNew([row])).rejects.toThrow(/notifications/);
  });

  it("pages through many accounts (1000 a page)", async () => {
    const profiles = Array.from({ length: 2345 }, (_, i) => ({ id: `u${String(i).padStart(5, "0")}` }));
    const { client } = fakeSupabase({ profiles });
    expect((await supabaseUpcomingDb(client).recipients("market_upcoming")).length).toBe(2345);
  });
});
