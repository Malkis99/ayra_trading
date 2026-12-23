"use client";

import { useMemo } from "react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import { calculatePropMetrics } from "@/lib/journal/prop";
import { isTradeReviewed } from "@/lib/journal/backtest";
import { getLocalDateString } from "@/lib/journal/stats";
import type { TradeSession } from "@/lib/journal/types";
import { useClock } from "@/lib/market/live-clock";
import { clockOf, isForexOpen, MAIN_SESSIONS, sessionDefs, windowStatus, type MainSessionId } from "@/lib/market/sessions";
import { useMarketSettings } from "@/lib/market/settings-store";
import { todaysQuests } from "@/lib/quests-view";
import { dayKeyInZone, weekdayOfKey } from "@/lib/day-key";
import { displayTimeZone } from "@/lib/time-zone";
import type { NudgeFacts } from "./nudges";
import { useCompanionNews, type NewsStatus } from "./use-news";

export interface CompanionFacts extends NudgeFacts {
  zone: string;
  questsDone: number;
  questsTotal: number;
  tradesToday: number;
  openSessions: { id: MainSessionId; end: number }[];
  sessionIds: TradeSession[];
  /** The nearest important event within the last half hour or ahead. */
  nearNews: { title: string; minutes: number } | null;
  /** An empty `news` means «nothing soon» only when this is «ready». */
  newsStatus: NewsStatus;
}

/** The person's day from saved data; null until the clock and the data are there. */
export function useCompanionFacts(enabled: boolean): CompanionFacts | null {
  const now = useClock("minute");
  const { dict } = useApp();
  const { gameState, gameDay } = useGame();
  const { accounts, trades, plans, ready } = useJournal();
  const [market] = useMarketSettings();
  const { events, status: newsStatus } = useCompanionNews(enabled, now);
  const timezone = gameState.profile?.timezone;
  return useMemo(() => {
    if (!enabled || !now || !ready) return null;
    const zone = displayTimeZone(timezone);
    const day = dayKeyInZone(new Date(now), zone);
    const [h, m] = clockOf(now, zone).split(":").map(Number);
    const journalDay = getLocalDateString(new Date(now), timezone);
    const quests = todaysQuests(gameState, gameDay).core;
    const open = quests.filter((q) => !gameState.completedQuestsToday[q.id] && !gameState.passedQuestsToday[q.id]);
    const defs = sessionDefs(market.sessions);
    const statuses = MAIN_SESSIONS.map((id) => ({ id, status: windowStatus(defs[id], now) }));
    const next = statuses.flatMap(({ id, status }) => (status.state === "closed" && status.next ? [{ id, at: status.next.start }] : [])).sort((a, b) => a.at - b.at)[0] ?? null;
    const openSessions = statuses.flatMap(({ id, status }) => (status.state === "open" ? [{ id, end: status.end }] : []));
    const limits = accounts.filter((a) => a.type === "prop" && !a.archivedAt).map((a) => calculatePropMetrics(a, trades, new Date(now))?.dailyLoss?.usedPct).filter((p): p is number => typeof p === "number");
    const names = dict.market.calendar.own.events as Record<string, string>;
    const timed = events.map((e) => ({ id: e.id, title: (e.code && names[e.code]) || e.title, at: Date.parse(e.starts_at) }));
    const near = timed.map((e) => ({ title: e.title, minutes: Math.round((e.at - now) / 60_000) })).filter((e) => e.minutes >= -30).sort((a, b) => Math.abs(a.minutes) - Math.abs(b.minutes))[0] ?? null;
    return {
      now, day, zone, minute: h * 60 + m, weekday: weekdayOfKey(day), trading: isForexOpen(now) && !gameState.isRestDay, rest: gameState.isRestDay,
      hasPlan: plans.some((p) => p.date === journalDay),
      unreviewed: trades.filter((t) => t.status === "closed" && t.closedAt && now - Date.parse(t.closedAt) < 48 * 3_600_000 && !isTradeReviewed(t)).length,
      questsOpen: open.length, questsTotal: quests.length, questsDone: quests.filter((q) => gameState.completedQuestsToday[q.id]).length,
      limitPct: limits.length ? Math.max(...limits) : null, session: next, openSessions, sessionIds: openSessions.map((s) => s.id),
      news: timed.filter((e) => e.at > now)[0] ?? null, nearNews: near, newsStatus,
      tradesToday: trades.filter((t) => getLocalDateString(new Date(t.openedAt), timezone) === journalDay).length,
    };
  }, [enabled, now, ready, timezone, gameState, gameDay, accounts, trades, plans, market.sessions, events, newsStatus, dict]);
}
