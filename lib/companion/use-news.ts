"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { EVENT_COLUMNS, type CalendarEvent } from "@/lib/market/feeds/calendar-view";
import { isImportantEvent } from "@/lib/market/feeds/today";

const HOUR = 3_600_000;
const REFRESH = 6 * HOUR;
/** One read for all pages of the visit: the calendar table is public and changes rarely. */
let cache: { at: number; events: CalendarEvent[] } | null = null;
let running: Promise<void> | null = null;

async function load(now: number): Promise<void> {
  const client = createSupabaseBrowserClient();
  if (!client) return;
  const { data, error } = await client.from("market_events").select(EVENT_COLUMNS)
    .gte("starts_at", new Date(now - HOUR).toISOString()).lt("starts_at", new Date(now + 36 * HOUR).toISOString())
    .order("starts_at", { ascending: true }).limit(200);
  if (!error) cache = { at: now, events: ((data ?? []) as unknown as CalendarEvent[]).filter((e) => isImportantEvent(e) && !e.time_tbd) };
}

/** Important calendar events from an hour ago to a day and a half ahead; empty while unknown or without a cloud. */
export function useCompanionNews(enabled: boolean, now: number): CalendarEvent[] {
  const [events, setEvents] = useState<CalendarEvent[]>(() => cache?.events ?? []);
  const stale = !cache || now - cache.at > REFRESH;
  useEffect(() => {
    if (!enabled || !now || !stale) return;
    let live = true;
    // after the page itself has loaded its own data
    const timer = setTimeout(() => {
      running ??= load(now).catch(() => undefined).finally(() => { running = null; });
      void running.then(() => { if (live && cache) setEvents(cache.events); });
    }, 3000);
    return () => { live = false; clearTimeout(timer); };
    // the clock ticks every minute; only a stale cache starts a new read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, stale, !now]);
  return events;
}
