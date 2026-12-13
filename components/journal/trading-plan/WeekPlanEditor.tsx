"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import type { WeekPlan } from "@/lib/journal/types";
import { WEEK_PLAN_LIMITS } from "@/lib/journal/week-plan";
import type { WeekPlanUpdate } from "./types";
import { WeekSection } from "./week/WeekSection";
import { WeekTextList } from "./week/WeekTextList";
import { WeekInstruments } from "./week/WeekInstruments";
import { WeekEvents } from "./week/WeekEvents";
import { WeekLimitsSection } from "./week/WeekLimitsSection";
import { WeekTasks } from "./week/WeekTasks";
import { WeekReviewSection } from "./week/WeekReviewSection";

const filled = (value: unknown) => typeof value === "string" ? value.trim().length > 0 : value !== undefined && value !== null;

/**
 * Week plan (PLAN2-W): goals, priorities, instruments, events, personal limits, tasks and review. Every section is
 * optional; weeks saved before PLAN2-W keep goals, focus and summary exactly as they were.
 */
export function WeekPlanEditor({ plan, update, todayStr }: { plan: WeekPlan; update: WeekPlanUpdate; todayStr: string }) {
  const { dict } = useApp(), t = dict.journal.weekPlan, tp = dict.journal.tradingPlan;
  const priorities = plan.priorities ?? [], instruments = plan.instruments ?? [], events = plan.events ?? [], tasks = plan.tasks ?? [];
  const limits = plan.limits ?? {}, review = plan.review ?? {};
  const countOf = (n: number, max: number) => (n ? formatString(t.count, { n, max }) : t.empty);
  const limitsFilled = [limits.maxLoss, limits.maxTrades, limits.maxTradingDays, limits.note].some(filled);
  const reviewFilled = [review.whatWorked, review.mistakes, review.improve, plan.summary].some(filled);
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2" data-testid="week-plan">
      <WeekSection id="week-goals" title={t.goals} hint={t.goalsHint} meta={countOf(plan.goals.length, WEEK_PLAN_LIMITS.goals)} defaultOpen>
        <WeekTextList
          items={plan.goals}
          onChange={goals => update(prev => ({ ...prev, goals }))}
          limit={WEEK_PLAN_LIMITS.goals}
          maxLength={WEEK_PLAN_LIMITS.rowText}
          itemLabel={t.goal}
          removeLabel={t.removeGoal}
          addLabel={t.addGoal}
          placeholder={tp.weekGoalPlaceholder}
          emptyText={t.empty}
          limitText={t.limitReached}
        />
      </WeekSection>

      <WeekSection id="week-priorities" title={t.priorities} hint={t.prioritiesHint} meta={priorities.length ? countOf(priorities.length, WEEK_PLAN_LIMITS.priorities) : undefined} defaultOpen={filled(plan.focus) || priorities.length > 0}>
        <div>
          <label htmlFor="plan-week-focus" className="mb-1 block text-xs font-semibold text-mu">{t.mainFocus}</label>
          <input
            id="plan-week-focus"
            type="text"
            value={plan.focus || ""}
            maxLength={WEEK_PLAN_LIMITS.focus}
            onChange={e => update(prev => ({ ...prev, focus: e.target.value.slice(0, WEEK_PLAN_LIMITS.focus) }))}
            placeholder={tp.weekFocusPlaceholder}
            className="input w-full text-xs"
          />
        </div>
        <WeekTextList
          items={priorities}
          onChange={next => update(prev => ({ ...prev, priorities: next }))}
          limit={WEEK_PLAN_LIMITS.priorities}
          maxLength={WEEK_PLAN_LIMITS.rowText}
          itemLabel={t.priority}
          removeLabel={t.removePriority}
          addLabel={t.addPriority}
          placeholder={t.priorityPlaceholder}
          emptyText=""
          limitText={t.limitReached}
        />
      </WeekSection>

      <WeekSection id="week-instruments" title={t.instruments} hint={t.instrumentsHint} meta={countOf(instruments.length, WEEK_PLAN_LIMITS.instruments)} defaultOpen={instruments.length > 0}>
        <WeekInstruments items={instruments} onChange={next => update(prev => ({ ...prev, instruments: next }))} />
      </WeekSection>

      <WeekSection id="week-events" title={t.events} hint={t.eventsHint} meta={countOf(events.length, WEEK_PLAN_LIMITS.events)} defaultOpen={events.length > 0}>
        <WeekEvents weekStartDate={plan.weekStartDate} todayStr={todayStr} items={events} onChange={next => update(prev => ({ ...prev, events: next }))} />
      </WeekSection>

      <WeekSection id="week-limits" title={t.limits} hint={t.limitsShort} defaultOpen={limitsFilled}>
        <WeekLimitsSection limits={limits} onChange={next => update(prev => ({ ...prev, limits: next }))} />
      </WeekSection>

      <WeekSection id="week-tasks" title={t.tasks} hint={t.tasksHint} meta={tasks.length ? formatString(t.tasksDone, { done: tasks.filter(task => task.done).length, total: tasks.length }) : t.empty} defaultOpen={tasks.length > 0}>
        <WeekTasks items={tasks} onChange={next => update(prev => ({ ...prev, tasks: next }))} />
      </WeekSection>

      <WeekSection id="week-review" title={t.review} hint={t.reviewHint} defaultOpen={reviewFilled} className="lg:col-span-2">
        <WeekReviewSection plan={plan} update={update} />
      </WeekSection>
    </div>
  );
}
