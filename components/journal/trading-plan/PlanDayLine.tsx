"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { dayMessages } from "@/lib/journal/day-messages";
import { dayStatus } from "@/lib/journal/trading-day";
import type { Strategy, TradingPlan } from "@/lib/journal/types";

/** The status, focus and setups of the day kept in this plan (set in the companion's «Trading day»). */
export function PlanDayLine({ plan, strategies }: { plan: TradingPlan; strategies: Strategy[] }) {
  const { lang } = useApp();
  const m = dayMessages(lang), status = dayStatus(plan), day = plan.day;
  if (!status) return null;
  const setups = (day?.setups ?? []).map((id) => strategies.find((s) => s.id === id)?.name).filter(Boolean).join(", ");
  return (
    <section aria-label={m.title} data-testid="plan-day" data-status={status} className="card flex flex-wrap items-baseline gap-x-5 gap-y-1 border border-line p-4 text-xs text-mu">
      <span className="text-sm font-semibold text-tx">{m.title}: {m.status[status]}</span>
      {day?.focus && <span className="min-w-0 [overflow-wrap:anywhere]">{m.focus.label}: <b className="text-tx">{day.focus}</b></span>}
      {setups && <span className="min-w-0 [overflow-wrap:anywhere]">{m.focus.setups}: <b className="text-tx">{setups}</b></span>}
    </section>
  );
}
