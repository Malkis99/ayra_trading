"use client";

import React from "react";
import { Check } from "lucide-react";
import { useApp } from "@/lib/context";
import { dayKeyInZone } from "@/lib/day-key";
import { formatString } from "@/lib/i18n";
import type { TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";
import { displayTimeZone } from "@/lib/time-zone";

type Props = { plan: TradingPlan; dayStr: string; gameDay: string; timezone: string | undefined; saved: boolean; update: DayPlanUpdate };

/** A plan made on an earlier day counts for today's «Preparation» only after today's confirmation (В16). */
export function PlanPrepConfirm({ plan, dayStr, gameDay, timezone: tz, saved, update }: Props) {
  const { dict, lang } = useApp();
  const dayOf = (iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? dayKeyInZone(new Date(iso), tz) : null);
  const made = dayOf(plan.firstSavedAt || plan.createdAt);
  const inAdvance = dayStr === gameDay && saved && !!made && made < gameDay;
  if (!inAdvance) return null;
  const confirmed = dayOf(plan.prepConfirmedAt) === gameDay;
  const tp = dict.journal.tradingPlan;
  const time = confirmed
    ? new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { hour: "2-digit", minute: "2-digit", timeZone: displayTimeZone(tz) }).format(new Date(plan.prepConfirmedAt!))
    : "";
  return (
    <div className="card p-4 border border-vi/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="prep-confirm">
      <div className="min-w-0">
        <h4 className="font-bold text-sm text-tx">{tp.prepConfirmTitle}</h4>
        <p className="text-xs text-mu mt-0.5">{tp.prepConfirmText}</p>
      </div>
      {confirmed ? (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-success shrink-0" data-testid="prep-confirmed">
          <Check size={14} aria-hidden="true" />
          {formatString(tp.prepConfirmedAt, { time })}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => update((prev) => ({ ...prev, prepConfirmedAt: new Date().toISOString() }))}
          className="btn-primary text-xs py-2 px-3 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
          data-testid="prep-confirm-btn"
        >
          {tp.prepConfirmBtn}
        </button>
      )}
    </div>
  );
}
