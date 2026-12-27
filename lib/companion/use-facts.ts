"use client";

import { useMemo } from "react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import { calculatePropMetrics } from "@/lib/journal/prop";
import { isTradeReviewed } from "@/lib/journal/backtest";
import { getLocalDateString } from "@/lib/journal/stats";
import { dayLoss, dayStatus, lossStreak, tradesOf, type DayLoss } from "@/lib/journal/trading-day";
import { planShapeBroken } from "@/lib/journal/plan-validation";
import type { TradeSession } from "@/lib/journal/types";
import { useClock } from "@/lib/market/live-clock";
import { clockOf, isForexOpen, MAIN_SESSIONS, sessionDefs, windowStatus, type MainSessionId } from "@/lib/market/sessions";
import { useMarketSettings } from "@/lib/market/settings-store";
import { todaysQuests } from "@/lib/quests-view";
import { addDaysToKey, dayKeyInZone, mondayOfKey, weekdayOfKey } from "@/lib/day-key";
import { resultDay } from "@/lib/journal/overview";
import { displayTimeZone } from "@/lib/time-zone";
import { leftOver, unfinished, type CompanionDesk } from "./desk";
import type { NudgeFacts } from "./nudges";
import { planStreak, type Pulse } from "./reactions";
import { useCompanionNews, type NewsStatus } from "./use-news";

export interface CompanionFacts extends NudgeFacts {
  zone: string;
  questsDone: number;
  questsTotal: number;
  tradesToday: number;
  /** What the companion answers to when it changes. */
  pulse: Pulse;
  /** The day of the Journal: the date of today's plan. */
  journalDay: string;
  /** The day's loss against the plan's own limit; null: no such limit. */
  planLoss: DayLoss | null;
  openSessions: { id: MainSessionId; start?: number; end: number }[];
  sessionIds: TradeSession[];
  /** The nearest important event within the last half hour or ahead. */
  nearNews: { title: string; minutes: number } | null;
  /** An empty `news` means «nothing soon» only when this is «ready». */
  newsStatus: NewsStatus;
  /** Important events from the last hour on, for the Market page. */
  newsList?: { id: string; title: string; at: number; country: string; previous: string | null }[];
}

/**
 * The person's day from saved data; null until the clock and the data of this very account are there. Every number is
 * counted from the Journal's records by the Journal's own functions, nothing is kept here.
 */
export function useCompanionFacts(enabled: boolean, desk?: CompanionDesk, owner?: string): CompanionFacts | null {
  const now = useClock("minute");
  const { dict } = useApp();
  const { gameState, gameDay } = useGame();
  const { accounts, trades, plans, ready, evidenceSnapshot } = useJournal();
  const foreign = owner !== undefined && !!evidenceSnapshot && evidenceSnapshot.owner !== owner;
  const [market] = useMarketSettings();
  const { events, status: newsStatus } = useCompanionNews(enabled, now);
  const timezone = gameState.profile?.timezone;
  return useMemo(() => {
    if (!enabled || !now || !ready || foreign) return null;
    const zone = displayTimeZone(timezone);
    const day = dayKeyInZone(new Date(now), zone);
    const [h, m] = clockOf(now, zone).split(":").map(Number);
    const journalDay = getLocalDateString(new Date(now), timezone);
    const stored = plans.find((p) => p.date === journalDay) ?? null, plan = stored && !planShapeBroken(stored) ? stored : null;
    const monday = mondayOfKey(journalDay);
    const planLoss = dayLoss(plan, trades, accounts.filter((a) => !a.archivedAt), timezone, new Date(now));
    const quests = todaysQuests(gameState, gameDay).core;
    const open = quests.filter((q) => !gameState.completedQuestsToday[q.id] && !gameState.passedQuestsToday[q.id]);
    const defs = sessionDefs(market.sessions);
    const statuses = MAIN_SESSIONS.map((id) => ({ id, status: windowStatus(defs[id], now) }));
    const next = statuses.flatMap(({ id, status }) => (status.state === "closed" && status.next ? [{ id, at: status.next.start }] : [])).sort((a, b) => a.at - b.at)[0] ?? null;
    const openSessions = statuses.flatMap(({ id, status }) => (status.state === "open" ? [{ id, start: status.start, end: status.end }] : []));
    const limits = accounts.filter((a) => a.type === "prop" && !a.archivedAt).map((a) => calculatePropMetrics(a, trades, new Date(now))?.dailyLoss?.usedPct).filter((p): p is number => typeof p === "number");
    const names = dict.market.calendar.own.events as Record<string, string>;
    const timed = events.map((e) => ({ id: e.id, title: (e.code && names[e.code]) || e.title, at: Date.parse(e.starts_at), country: e.country, previous: e.previous }));
    const later = (desk?.days[addDaysToKey(day, 1)] ?? []).filter((e) => !e.done);
    const undone = unfinished(desk, day), old = leftOver(desk, day)[0];
    const near = timed.map((e) => ({ title: e.title, minutes: Math.round((e.at - now) / 60_000) })).filter((e) => e.minutes >= -30).sort((a, b) => Math.abs(a.minutes) - Math.abs(b.minutes))[0] ?? null;
    return {
      now, day, zone, minute: h * 60 + m, weekday: weekdayOfKey(day), trading: isForexOpen(now) && !gameState.isRestDay, rest: gameState.isRestDay,
      hasPlan: stored !== null, journalDay, planLoss, planLossPct: planLoss?.pct ?? null, status: dayStatus(plan), streak: lossStreak(trades, journalDay, timezone), maxTrades: plan?.limits?.maxTrades ?? null,
      unreviewed: trades.filter((t) => t.status === "closed" && t.closedAt && now - Date.parse(t.closedAt) < 48 * 3_600_000 && !isTradeReviewed(t)).length,
      questsOpen: open.length, questsTotal: quests.length, questsDone: quests.filter((q) => gameState.completedQuestsToday[q.id]).length,
      limitPct: limits.length ? Math.max(...limits) : null, session: next, openSessions, sessionIds: openSessions.map((s) => s.id),
      entries: (desk?.days[day] ?? []).filter((e) => e.at && !e.done), undone: undone.length ? { n: undone.length, text: undone[0].text } : null, old: old ? { id: old.entry.id, day: old.day, back: old.back, text: old.entry.text } : null, brief: true, tomorrow: later.length ? { n: later.length, text: later[0].text } : null, newsList: timed.filter((e) => e.at > now - 3_600_000),
      news: timed.filter((e) => e.at > now)[0] ?? null, nearNews: near, newsStatus,
      week: { monday, closed: trades.filter((t) => t.status === "closed" && resultDay(t, timezone) >= monday && resultDay(t, timezone) <= journalDay).length },
      tradesToday: tradesOf(trades, journalDay, timezone).length,
      pulse: {
        day: journalDay, status: dayStatus(plan), listDone: !!plan?.checklist.length && plan.checklist.every((i) => i.done), trades: trades.length, made: trades.reduce((at, t) => Math.max(at, Date.parse(t.createdAt) || 0), 0), reviewed: trades.filter(isTradeReviewed).length,
        questsDone: gameState.isRestDay ? 0 : quests.filter((q) => gameState.completedQuestsToday[q.id]).length, questsTotal: gameState.isRestDay ? 0 : quests.length, level: gameState.level, planDays: planStreak(plans, journalDay),
      },
    };
  }, [enabled, now, ready, foreign, timezone, gameState, gameDay, accounts, trades, plans, market.sessions, events, newsStatus, dict, desk]);
}
