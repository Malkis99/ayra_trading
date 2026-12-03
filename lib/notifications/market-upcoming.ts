import { shouldStore } from "./preferences";
import { defaultSettings, type NotificationPreference, type NotificationSettings } from "./types";

/**
 * NOTIF-02A: the first server producer — «an important event of the official calendar is coming up» (docs/notifications-
 * market-upcoming.md). It runs inside the existing Market feeds collector (no schedule of its own): every run looks at the
 * stored calendar for high-importance events starting within UPCOMING_WINDOW_MS and gives each signed-in account one
 * inbox row per event and start time. It never promises «15 / 5 minutes before»: the collector runs every 10 minutes
 * (every 2 minutes 12:00–15:59 UTC on weekdays), so a notice arrives ~20–30 minutes ahead when the runs are on time, later
 * if they are late, and never once the event has started (a missed window is not sent afterwards).
 */
export const UPCOMING_TYPE = "market_upcoming";
export const UPCOMING_WINDOW_MS = 30 * 60_000;
/** An event starting sooner than this is not announced any more: the notice would arrive with the event. */
export const UPCOMING_MIN_LEAD_MS = 2 * 60_000;
/** The calendar has a few high-importance events a day; more in one window means wrong data, not a busy day. */
export const UPCOMING_MAX_EVENTS = 12;
export const UPCOMING_HREF = "/market?tab=calendar";
const INSERT_CHUNK = 500;

export interface UpcomingEvent {
  id: string;
  source: string;
  code: string | null;
  title: string;
  /** ISO, UTC */
  starts_at: string;
  importance: number;
  status: string;
  time_tbd: boolean;
  hidden: boolean;
  schedule_meta?: { sequence?: number; cancelled?: boolean } | null;
}
export interface Recipient {
  user_id: string;
  /** null: the account never saved its settings (the defaults apply) */
  settings: NotificationSettings | null;
  preferences: NotificationPreference[];
}
export interface NotificationRow {
  user_id: string;
  event_key: string;
  type_code: string;
  payload: { subject: string; code?: string; starts_at: string; source: string };
  href: string;
}
/** Server-only access (service role). Accounts being deleted are never recipients. */
export interface UpcomingDb {
  upcomingEvents(fromIso: string, toIso: string): Promise<UpcomingEvent[]>;
  recipients(type: string): Promise<Recipient[]>;
  /** Inserts the rows not stored yet (UNIQUE user_id, event_key, type_code); returns how many were new. */
  insertNew(rows: NotificationRow[]): Promise<number>;
}

/** One key per event and announced start: a moved event is announced again for its new time, a re-run never twice. */
export const upcomingKey = (e: Pick<UpcomingEvent, "id" | "starts_at">) => `upcoming:${e.id}@${new Date(e.starts_at).toISOString()}`;

/** Only what the stored calendar states for sure: important, scheduled, an exact time, not hidden or cancelled, ahead. */
export function announceable(e: UpcomingEvent, now: number): boolean {
  const at = Date.parse(e.starts_at);
  return e.importance === 3 && e.status === "scheduled" && !e.time_tbd && !e.hidden && e.schedule_meta?.cancelled !== true
    && Number.isFinite(at) && at - now >= UPCOMING_MIN_LEAD_MS && at - now <= UPCOMING_WINDOW_MS
    && /^[a-z]+:[A-Za-z0-9_.:-]{1,120}$/.test(e.id) && e.title.trim().length > 0;
}

export function upcomingRows(events: UpcomingEvent[], recipients: Recipient[]): NotificationRow[] {
  const rows: NotificationRow[] = [];
  for (const r of recipients) {
    // the site inbox: quiet hours do not hold it back (they hold external delivery, none exists yet); the master switch,
    // the type's switch and the minimum importance do. General economic events are not tied to an instrument.
    if (!shouldStore(UPCOMING_TYPE, r.settings ?? defaultSettings(), r.preferences, 3, [])) continue;
    for (const e of events) {
      rows.push({
        user_id: r.user_id, event_key: upcomingKey(e), type_code: UPCOMING_TYPE, href: UPCOMING_HREF,
        payload: { subject: e.title.slice(0, 300), ...(e.code && /^[a-z0-9_]{2,40}$/.test(e.code) ? { code: e.code } : {}), starts_at: new Date(e.starts_at).toISOString(), source: e.source },
      });
    }
  }
  return rows;
}

export interface UpcomingOutcome { items: number; issues: string[] }

export async function produceUpcoming(db: UpcomingDb, now: number): Promise<UpcomingOutcome> {
  const stored = await db.upcomingEvents(new Date(now + UPCOMING_MIN_LEAD_MS).toISOString(), new Date(now + UPCOMING_WINDOW_MS).toISOString());
  const events = stored.filter((e) => announceable(e, now));
  if (!events.length) return { items: 0, issues: [] };
  // a flood of «important» events in half an hour is a data problem: announce nothing rather than spam everyone
  if (events.length > UPCOMING_MAX_EVENTS) return { items: 0, issues: [`upcoming: ${events.length} important events in ${UPCOMING_WINDOW_MS / 60_000} min, nothing sent`] };
  const rows = upcomingRows(events, await db.recipients(UPCOMING_TYPE));
  let items = 0;
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) items += await db.insertNew(rows.slice(i, i + INSERT_CHUNK));
  return { items, issues: [] };
}
