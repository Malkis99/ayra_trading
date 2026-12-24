"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { EVENT_COLUMNS, type CalendarEvent } from "@/lib/market/feeds/calendar-view";
import { isImportantEvent } from "@/lib/market/feeds/today";

const MIN = 60_000, HOUR = 60 * MIN;
const REFRESH = 6 * HOUR;
/** The pause after the first, the second and every later failure. */
const RETRY = [5 * MIN, 15 * MIN, 30 * MIN];
/** An answer that does not come is a failure too, otherwise it would block every later try. */
const ANSWER_MS = 20_000;

/** «unknown»: the calendar could not be read, so an empty list does not mean that nothing is coming. */
export type NewsStatus = "loading" | "ready" | "unknown";
export interface CompanionNews {
  events: CalendarEvent[];
  status: NewsStatus;
}

/** One read for all pages of the visit: the calendar table is public and changes rarely. */
let cache: { at: number; events: CalendarEvent[] } | null = null;
let running: Promise<void> | null = null;
let failures = 0;
let retryAt = 0;
const NONE: CalendarEvent[] = [];

async function load(now: number): Promise<CalendarEvent[]> {
  const client = createSupabaseBrowserClient();
  if (!client) throw new Error("no cloud");
  const { data, error } = await client.from("market_events").select(EVENT_COLUMNS)
    .gte("starts_at", new Date(now - HOUR).toISOString()).lt("starts_at", new Date(now + 36 * HOUR).toISOString())
    .order("starts_at", { ascending: true }).limit(200);
  if (error) throw error;
  return ((data ?? []) as unknown as CalendarEvent[]).filter((e) => isImportantEvent(e) && !e.time_tbd);
}

async function refresh(now: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const events = await Promise.race([load(now), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), ANSWER_MS); })]);
    cache = { at: now, events };
    failures = 0;
    retryAt = 0;
  } catch {
    retryAt = Date.now() + RETRY[Math.min(failures, RETRY.length - 1)];
    failures++;
  } finally {
    clearTimeout(timer);
    running = null;
  }
}

/** Important calendar events from an hour ago to a day and a half ahead, and whether they are really known. */
export function useCompanionNews(enabled: boolean, now: number): CompanionNews {
  const [, setAnswers] = useState(0);
  const stale = !cache || now - cache.at > REFRESH;
  // `now` ticks every minute while the tab is visible, so the pause ends by itself
  const due = enabled && now > 0 && stale && now >= retryAt;
  useEffect(() => {
    if (!due) return;
    let live = true;
    // after the page itself has loaded its own data
    const timer = setTimeout(() => {
      running ??= refresh(Date.now());
      void running.then(() => { if (live) setAnswers((n) => n + 1); });
    }, 3000);
    return () => { live = false; clearTimeout(timer); };
  }, [due]);
  return { events: cache?.events ?? NONE, status: !stale ? "ready" : failures > 0 ? "unknown" : "loading" };
}
