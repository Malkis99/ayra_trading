"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { Segmented } from "@/components/ui";
import type { WeekLimits, WeekPlan } from "@/lib/journal/types";
import { WEEK_PLAN_LIMITS, weekLimitProblems } from "@/lib/journal/week-plan";
import { LimitHint, limitFieldProps } from "../LimitHint";

const wholeNumber = (raw: string, max: number) => {
  if (!raw.trim()) return undefined;
  const value = Math.trunc(Number(raw));
  return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : undefined;
};

/** Personal weekly limits and a note. Independent of Prop Rules; nothing here is checked against a broker. */
export function WeekLimitsSection({ limits, onChange }: { limits: WeekLimits; onChange: (limits: WeekLimits) => void }) {
  const { dict } = useApp(), t = dict.journal.weekPlan;
  // The unit chosen while the loss field is empty lives only here: no limit is saved until a value is entered.
  const [emptyUnit, setEmptyUnit] = React.useState<"r" | "percent">("r");
  const unit = limits.maxLoss?.type ?? emptyUnit;
  const problems = weekLimitProblems({ limits } as WeekPlan);
  return (
    <div className="space-y-3">
      <p className="text-xs text-mu">{t.limitsHint}</p>
      <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <div className="min-w-0 sm:col-span-2 lg:col-span-1 xl:col-span-2">
          <label htmlFor="week-max-loss" className="mb-1 block text-[11px] text-mu">{t.maxLoss}</label>
          <div className="flex gap-1">
            <input
              id="week-max-loss"
              {...limitFieldProps("week-max-loss-hint", problems.maxLoss)}
              type="number"
              min={0}
              step="any"
              value={limits.maxLoss?.value ?? ""}
              onChange={e => {
                const value = e.target.value ? parseFloat(e.target.value) : undefined;
                if (value == null || !Number.isFinite(value)) setEmptyUnit(unit);
                onChange({ ...limits, maxLoss: value != null && Number.isFinite(value) ? { type: unit, value } : undefined });
              }}
              className="input min-w-0 flex-1 text-xs"
            />
            <Segmented<"r" | "percent">
              name={t.maxLoss}
              value={unit}
              onChange={type => (limits.maxLoss ? onChange({ ...limits, maxLoss: { ...limits.maxLoss, type } }) : setEmptyUnit(type))}
              className="w-28 flex-none"
              options={[
                { value: "r", label: "R", tone: "neutral" },
                { value: "percent", label: "%", tone: "neutral" },
              ]}
            />
          </div>
          <LimitHint id="week-max-loss-hint" problem={problems.maxLoss} />
        </div>
        <div className="min-w-0">
          <label htmlFor="week-max-trades" className="mb-1 block text-[11px] text-mu">{t.maxTrades}</label>
          <input id="week-max-trades" {...limitFieldProps("week-max-trades-hint", problems.maxTrades)} type="number" min={0} step={1} value={limits.maxTrades ?? ""} onChange={e => onChange({ ...limits, maxTrades: wholeNumber(e.target.value, Number.MAX_SAFE_INTEGER) })} className="input w-full text-xs" />
          <LimitHint id="week-max-trades-hint" problem={problems.maxTrades} />
        </div>
        <div className="min-w-0">
          <label htmlFor="week-max-days" className="mb-1 block text-[11px] text-mu">{t.maxTradingDays}</label>
          <input id="week-max-days" {...limitFieldProps("week-max-days-hint", problems.maxTradingDays)} type="number" min={0} max={WEEK_PLAN_LIMITS.maxTradingDays} step={1} value={limits.maxTradingDays ?? ""} onChange={e => onChange({ ...limits, maxTradingDays: wholeNumber(e.target.value, WEEK_PLAN_LIMITS.maxTradingDays) })} className="input w-full text-xs" />
          <LimitHint id="week-max-days-hint" problem={problems.maxTradingDays} />
        </div>
      </div>
      <div>
        <label htmlFor="week-limit-note" className="mb-1 block text-[11px] text-mu">{t.limitNote}</label>
        <textarea id="week-limit-note" rows={2} maxLength={WEEK_PLAN_LIMITS.limitNote} value={limits.note ?? ""} onChange={e => onChange({ ...limits, note: e.target.value.slice(0, WEEK_PLAN_LIMITS.limitNote) })} placeholder={t.limitNotePlaceholder} className="input w-full text-xs" />
      </div>
    </div>
  );
}
