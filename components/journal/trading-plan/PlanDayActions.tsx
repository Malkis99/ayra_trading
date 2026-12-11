"use client";

import React from "react";
import { Copy, Sparkles } from "lucide-react";
import { useApp } from "@/lib/context";
import type { Account } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

/** The prop account's daily loss as a percent plan limit (money limits need a positive initial balance). */
export function propDailyLossLimit(account: Account): { type: "r" | "percent"; value: number } | undefined {
  const r = account.propRules!;
  let maxDailyLossLimit: { type: "r" | "percent"; value: number } | undefined = undefined;
  if (r.maxDailyLoss) {
    const initBal = r.initialBalance ?? account.startBalance ?? 0;
    if (r.maxDailyLoss.type === "percent") {
      maxDailyLossLimit = { type: "percent", value: r.maxDailyLoss.value };
    } else if (initBal > 0) {
      const pct = Number(((r.maxDailyLoss.value / initBal) * 100).toFixed(2));
      maxDailyLossLimit = { type: "percent", value: pct };
    }
  }
  return maxDailyLossLimit;
}

/** «Copy from previous day» and «Apply limits from prop account rules». */
export function PlanDayActions({ onCopy, propAccount, update }: { onCopy: () => void; propAccount: Account | undefined; update: DayPlanUpdate }) {
  const { dict, showToast } = useApp();
  return (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              data-plan-dialog-action="true"
              onClick={onCopy}
              className="btn-ghost text-xs py-1.5 px-3 flex items-center gap-1.5 text-acc hover:text-tx border border-line rounded-xl"
            >
              <Copy size={16} aria-hidden="true" />
              <span>{dict.journal.tradingPlan.copyPrevPlanBtn}</span>
            </button>

            {propAccount && propAccount.propRules && (
              <button
                type="button"
                onClick={() => {
                  const maxDailyLossLimit = propDailyLossLimit(propAccount);
                  update((prev) => ({
                    ...prev,
                    limits: {
                      ...prev.limits,
                      maxDailyLoss: maxDailyLossLimit || prev.limits?.maxDailyLoss,
                    },
                  }));
                  showToast(dict.journal.propRules.applyLimitsBtn);
                }}
                className="btn-ghost text-xs py-1.5 px-3 flex items-center gap-1.5 text-vi hover:text-tx border border-vi/30 bg-vi/10 rounded-xl font-medium"
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>{dict.journal.propRules.applyLimitsBtn}</span>
              </button>
            )}
          </div>
  );
}
