"use client";

import React, { useState } from "react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import type { Trade, WeekPlan } from "@/lib/journal/types";
import { AppStorage } from "@/lib/storage";
import { addDaysToKey, dayKeyInZone, mondayOfKey, tryAddDaysToKey } from "@/lib/day-key";
import { resultDay } from "@/lib/journal/overview";
import { findPatterns, MIN_GROUP, weekSum } from "@/lib/companion/insights";
import { planPeriodFacts, weekPlanFacts } from "@/lib/journal/plan-facts";
import { getDemoTrades } from "@/lib/journal/demo-trades";
import { formatNumber, formatString } from "@/lib/i18n";
import { Button, Input } from "@/components/ui";

/**
 * Weekly review over the Journal's own records. Read-only projections plus one explicit
 * "next week action" write; no trading rules or money calculations live here.
 */
export function WeeklyReviewTab({
  isDemoMode,
  activeTrades,
}: {
  isDemoMode: boolean;
  activeTrades?: Trade[];
}) {
  const { trades, plans, weekPlans, saveWeekPlan } = useJournal();
  const { gameState } = useGame();
  const { dict, lang, showToast } = useApp();
  const t = dict.journal.weeklyReview;
  const mistakeNames = dict.journal.mistakes as Record<string, string>;
  const mistakeName = (id: string) => (Object.hasOwn(mistakeNames, id) ? mistakeNames[id] : id);
  const tz = gameState.profile?.timezone || "UTC";
  const liveTrades = activeTrades ?? (isDemoMode ? getDemoTrades() : trades);

  const today = mondayOfKey(dayKeyInZone(new Date(), tz));
  const [picked, setPicked] = useState(() => mondayOfKey(dayKeyInZone(new Date(), tz)));
  const [typed, setTyped] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saved, setSaved] = useState(false);

  const kept = liveTrades.filter((trade) => !trade.deletedAt);
  const first = kept.length
    ? kept
        .map((trade) => mondayOfKey(resultDay(trade, tz)))
        .reduce((earliest, week) => (week < earliest ? week : earliest))
    : today;

  const week = weekSum(liveTrades, plans, weekPlans, tz, picked);
  const sunday = addDaysToKey(picked, 6);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const patterns = findPatterns(liveTrades, plans, tz, nowMs);
  const context = {
    owner: AppStorage.getActiveSpaceId(),
    accounts: "all" as const,
    from: picked,
    to: sunday,
    timezone: tz,
    asOf: nowIso,
  };
  const planFacts = planPeriodFacts(plans, liveTrades, context);
  const existingWeekPlan = weekPlans.find((w) => w.weekStartDate === picked && !w.deletedAt) ?? null;
  const factsWeek: WeekPlan = existingWeekPlan ?? {
    weekStartDate: picked,
    goals: [""],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const weekFacts = weekPlanFacts(factsWeek, plans, liveTrades, context);

  const targetWeek = addDaysToKey(picked, 7);
  const nextWeekPlan = weekPlans.find((w) => w.weekStartDate === targetWeek && !w.deletedAt);
  // what is already saved for that week stays in sight, so an empty field never wipes it
  const action = typed ?? nextWeekPlan?.focus ?? "";

  const fewTrades = week.closed < 3;
  const repeatedPattern = patterns.found.find(
    (pattern) => pattern.kind === "mistake" && pattern.gap < 0 && pattern.n >= MIN_GROUP
  );
  const repeated =
    week.closed >= 3
      ? repeatedPattern
        ? { id: repeatedPattern.key, n: repeatedPattern.n, r: repeatedPattern.total }
        : week.mistakes.find((mistake) => mistake.n > 1) ?? null
      : null;
  const isEmptyWeek =
    week.closed === 0 && week.entries === 0 && week.planned === 0 && !existingWeekPlan;
  const navigationLimited = first > today;
  const prevDisabled = navigationLimited || picked <= first;
  const nextDisabled = navigationLimited || picked >= today;

  const num = (value: number) => formatNumber(lang, value, { maximumFractionDigits: 2 });
  const rValue = (value: number | null) => (value === null ? t.noData : `${num(value)} R`);

  const show = (monday: string) => {
    setPicked(monday);
    setTyped(null);
    setSaved(false);
    setSaveFailed(false);
  };

  const move = (days: number) => {
    const next = tryAddDaysToKey(picked, days);
    if (!next || next < first || next > today) return;
    show(next);
  };

  const handleSave = async () => {
    if (isDemoMode || !action.trim()) return;
    setSaveFailed(false);
    setSaved(false);
    try {
      const saveNow = new Date().toISOString();
      const nextPlan: WeekPlan = nextWeekPlan
        ? { ...nextWeekPlan, focus: action.trim(), updatedAt: saveNow }
        : {
            weekStartDate: targetWeek,
            goals: [""],
            focus: action.trim(),
            createdAt: saveNow,
            updatedAt: saveNow,
          };
      await Promise.resolve(saveWeekPlan(nextPlan));
      setSaved(true);
      showToast(t.savedNextWeekAction);
    } catch {
      setSaveFailed(true);
      showToast(t.saveError);
    }
  };

  return (
    <section className="min-w-0 space-y-4" data-testid="weekly-review" aria-label={t.title}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="h3">{t.title}</h2>
          <p className="text-sm text-mu">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t.title}>
          <Button
            size="sm"
            variant="secondary"
            aria-label={t.prevWeek}
            title={t.prevWeek}
            disabled={prevDisabled}
            onClick={() => move(-7)}
            data-testid="weekly-prev-week"
          >
            ←
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={picked === today || navigationLimited}
            onClick={() => show(today)}
            data-testid="weekly-this-week"
          >
            {t.thisWeek}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-label={t.nextWeek}
            title={t.nextWeek}
            disabled={nextDisabled}
            onClick={() => move(7)}
            data-testid="weekly-next-week"
          >
            →
          </Button>
        </div>
      </header>

      <p className="text-sm text-mu" data-testid="weekly-range">
        {picked} — {sunday}
      </p>
      {navigationLimited && (
        <p role="status" className="text-xs text-amber-300" data-testid="weekly-navigation-limited">
          {t.navigationLimited}
        </p>
      )}
      {isEmptyWeek && (
        <p role="status" className="text-sm text-mu" data-testid="weekly-empty">
          {t.emptyWeek}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-mu">{t.closedTrades}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-closed">
            {week.closed === 0 ? t.noClosedTrades : num(week.closed)}
          </dd>
        </div>
        <div>
          <dt className="text-mu">{t.winningTrades}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-winning">{num(week.wins)}</dd>
        </div>
        <div>
          <dt className="text-mu">{t.entries}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-entries">{num(week.entries)}</dd>
        </div>
        <div>
          <dt className="text-mu">{t.netR}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-net-r">
            {week.unknown >= week.closed ? t.noData : rValue(week.netR)}
          </dd>
        </div>
        <div>
          <dt className="text-mu">{t.bestDay}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-best-day">
            {week.best ? `${week.best.date} · ${rValue(week.best.r)}` : t.noData}
          </dd>
        </div>
        <div>
          <dt className="text-mu">{t.hardDay}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-hard-day">
            {week.worst ? `${week.worst.date} · ${rValue(week.worst.r)}` : t.noData}
          </dd>
        </div>
        <div>
          <dt className="text-mu">{t.unfilled}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-unfilled">{num(week.unfilled)}</dd>
        </div>
        <div>
          <dt className="text-mu">{t.plannedDays}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-planned-days">{num(week.planned)}</dd>
        </div>
        <div>
          <dt className="text-mu">{t.closedDays}</dt>
          <dd className="font-semibold tabular-nums" data-testid="weekly-closed-days">{num(week.closedDays)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-mu">{t.planFollowed}</dt>
          <dd className="font-semibold" data-testid="weekly-plan-followed">
            {t.followedYes}: {num(week.followed.yes)} · {t.followedPartly}: {num(week.followed.partly)} ·{" "}
            {t.followedNo}: {num(week.followed.no)}
          </dd>
        </div>
      </dl>

      {fewTrades && (
        <section className="rounded-xl border border-line bg-s1 p-4 space-y-1" data-testid="weekly-few-trades">
          <h3 className="text-sm font-semibold">{t.fewTrades}</h3>
          <p className="text-xs text-mu">{t.smallWeek}</p>
          <p className="text-sm">{t.fewTradesText}</p>
        </section>
      )}

      <section className="rounded-xl border border-line bg-s1 p-4 space-y-2" data-testid="weekly-plan-vs-fact">
        <h3 className="text-sm font-semibold">{t.planVsFact}</h3>
        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div>
            <dt className="text-mu">{t.plannedDays}</dt>
            <dd className="font-semibold tabular-nums" data-testid="facts-planned-days">
              {planFacts.status === "ready" ? num(planFacts.plannedDays) : t.noData}
            </dd>
          </div>
          <div>
            <dt className="text-mu">{t.confirmedPrepDays}</dt>
            <dd className="font-semibold tabular-nums" data-testid="facts-confirmed-prep">
              {planFacts.status === "ready" ? num(planFacts.confirmedPreparationDays) : t.noData}
            </dd>
          </div>
          <div>
            <dt className="text-mu">{t.completedReviews}</dt>
            <dd className="font-semibold tabular-nums" data-testid="facts-completed-reviews">
              {planFacts.status === "ready" ? num(planFacts.completedReviewDays) : t.noData}
            </dd>
          </div>
          <div>
            <dt className="text-mu">{t.unknownDays}</dt>
            <dd className="font-semibold tabular-nums" data-testid="facts-unknown-days">
              {planFacts.status === "ready" ? num(planFacts.unknownHistoricalDays) : t.noData}
            </dd>
          </div>
          <div>
            <dt className="text-mu">{t.goals}</dt>
            <dd className="font-semibold" data-testid="facts-goals">
              {existingWeekPlan ? formatString(t.goalsCount, { n: weekFacts.goals }) : t.noData}
            </dd>
          </div>
          <div>
            <dt className="text-mu">{t.focusFilled}</dt>
            <dd className="font-semibold" data-testid="facts-focus">
              {existingWeekPlan ? (weekFacts.focusFilled ? t.followedYes : t.followedNo) : t.noData}
            </dd>
          </div>
          <div>
            <dt className="text-mu">{t.summaryFilled}</dt>
            <dd className="font-semibold" data-testid="facts-summary-filled">
              {existingWeekPlan ? (weekFacts.summaryFilled ? t.followedYes : t.followedNo) : t.noData}
            </dd>
          </div>
        </dl>
      </section>

      {!fewTrades && (
        <section className="rounded-xl border border-line bg-s1 p-4 space-y-2" data-testid="weekly-repeated-mistake">
          <h3 className="text-sm font-semibold">{t.repeatedMistake}</h3>
          {repeated ? (
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
              <span className="font-semibold" data-testid="repeated-mistake-id">{mistakeName(repeated.id)}</span>
              <span data-testid="repeated-mistake-count">
                {formatString(t.repeatedMistakeCount, { n: repeated.n })}
              </span>
              <span data-testid="repeated-mistake-r">
                {formatString(t.repeatedMistakeR, { r: num(repeated.r) })}
              </span>
            </p>
          ) : (
            <p className="text-sm text-mu">{t.repeatedMistakeNone}</p>
          )}
        </section>
      )}

      <section className="rounded-xl border border-line bg-s1 p-4 space-y-2" data-testid="weekly-mistakes">
        <h3 className="text-sm font-semibold">{t.thisWeekMistakes}</h3>
        {week.mistakes.length ? (
          <ul className="space-y-1 text-sm">
            {week.mistakes.map((mistake) => (
              <li key={mistake.id} className="flex flex-wrap gap-x-3">
                <span className="font-semibold">{mistakeName(mistake.id)}</span>
                <span>{formatString(t.repeatedMistakeCount, { n: mistake.n })}</span>
                <span>{formatString(t.repeatedMistakeR, { r: num(mistake.r) })}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-mu">{t.noMistakesThisWeek}</p>
        )}
      </section>

      {!fewTrades && (
        <section className="rounded-xl border border-line bg-s1 p-4 space-y-2" data-testid="weekly-lessons">
          <h3 className="text-sm font-semibold">{t.lessons}</h3>
          {week.lessons.length ? (
            <ul className="space-y-1 text-sm">
              {week.lessons.map((lesson, index) => (
                <li key={`${lesson.date}-${index}`}>
                  <span className="text-mu">{lesson.date}</span> · {lesson.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-mu">{t.noLessons}</p>
          )}
        </section>
      )}

      <section className="rounded-xl border border-line bg-s1 p-4 space-y-3" data-testid="weekly-plan-summary">
        <div>
          <h3 className="text-sm font-semibold">{t.goals}</h3>
          {week.goals.length ? (
            <ul className="mt-1 space-y-1 text-sm">
              {week.goals.map((goal, index) => (
                <li key={`${index}-${goal}`}>{goal}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-mu">{t.noData}</p>
          )}
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t.tasks}</h3>
          <p className="text-sm" data-testid="weekly-tasks">
            {week.tasks ? `${num(week.tasks.done)} / ${num(week.tasks.all)}` : t.noData}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t.summary}</h3>
          <p className="text-sm" data-testid="weekly-summary">
            {week.summary || t.noData}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-s1 p-4 space-y-2" data-testid="weekly-next-action">
        <h3 className="text-sm font-semibold">{t.nextWeekAction}</h3>
        <Input
          label={t.nextWeekAction}
          placeholder={t.nextWeekActionPlaceholder}
          value={action}
          onChange={(event) => {
            setTyped(event.target.value);
            setSaved(false);
            setSaveFailed(false);
          }}
        />
        {!isDemoMode && (
          <Button size="sm" disabled={!action.trim()} onClick={handleSave} data-testid="weekly-save-action">
            {t.saveNextWeekAction}
          </Button>
        )}
        {saved && (
          <p role="status" className="text-xs text-long" data-testid="weekly-saved-action">
            {t.savedNextWeekAction}
          </p>
        )}
        {saveFailed && (
          <p role="alert" className="text-xs text-danger" data-testid="weekly-save-error">
            {t.saveError}
          </p>
        )}
      </section>
    </section>
  );
}
