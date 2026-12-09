"use client";

import React from "react";
import { useApp } from "@/lib/context";
import type { TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

/** Free day note (max 500). */
export function PlanNoteSection({ plan, update }: { plan: TradingPlan; update: DayPlanUpdate }) {
  const { dict } = useApp();
  return (
            <div className="card p-4 space-y-3 border border-line lg:col-span-2">
              <h4 className="font-bold text-sm text-tx">
                {dict.journal.tradingPlan.noteTitle}
              </h4>
              <textarea
                value={plan.note || ""}
                onChange={(e) =>
                  update((prev) => ({ ...prev, note: e.target.value.slice(0, 500) }))
                }
                maxLength={500}
                rows={3}
                placeholder={dict.journal.tradingPlan.notePlaceholder}
                className="input text-xs w-full"
              />
            </div>
  );
}
