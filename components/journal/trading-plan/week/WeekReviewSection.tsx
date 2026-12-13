"use client";

import React from "react";
import { useApp } from "@/lib/context";
import type { WeekPlan, WeekReview } from "@/lib/journal/types";
import { WEEK_PLAN_LIMITS } from "@/lib/journal/week-plan";
import type { WeekPlanUpdate } from "../types";

/** End-of-week reflection. The existing `summary` stays and is shown as the overall result. */
export function WeekReviewSection({ plan, update }: { plan: WeekPlan; update: WeekPlanUpdate }) {
  const { dict } = useApp(), t = dict.journal.weekPlan;
  const review = plan.review ?? {};
  const field = (key: keyof WeekReview, label: string, placeholder: string) => (
    <div className="min-w-0">
      <label htmlFor={`week-review-${key}`} className="mb-1 block text-xs font-semibold text-mu">{label}</label>
      <textarea
        id={`week-review-${key}`}
        rows={3}
        maxLength={WEEK_PLAN_LIMITS.reviewText}
        value={review[key] ?? ""}
        onChange={e => update(prev => ({ ...prev, review: { ...(prev.review ?? {}), [key]: e.target.value.slice(0, WEEK_PLAN_LIMITS.reviewText) } }))}
        placeholder={placeholder}
        className="input w-full text-xs"
      />
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {field("whatWorked", t.whatWorked, t.whatWorkedPlaceholder)}
        {field("mistakes", t.mistakes, t.mistakesPlaceholder)}
        {field("improve", t.improve, t.improvePlaceholder)}
      </div>
      <div>
        <label htmlFor="plan-week-summary" className="mb-1 block text-xs font-semibold text-mu">{t.summary}</label>
        <textarea
          id="plan-week-summary"
          rows={3}
          maxLength={WEEK_PLAN_LIMITS.summary}
          value={plan.summary ?? ""}
          onChange={e => update(prev => ({ ...prev, summary: e.target.value.slice(0, WEEK_PLAN_LIMITS.summary) }))}
          placeholder={dict.journal.tradingPlan.weekSummaryPlaceholder}
          className="input w-full text-xs"
        />
      </div>
    </div>
  );
}
