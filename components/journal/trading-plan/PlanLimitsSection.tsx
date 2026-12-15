"use client";

import React, { useMemo } from "react";
import { Info } from "lucide-react";
import { useApp } from "@/lib/context";
import { Segmented } from "@/components/ui";
import type { PlanLimits, RiskLimit, Strategy, TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";
import { dayLimitProblems } from "@/lib/journal/plan-validation";
import { LimitHint, limitFieldProps } from "./LimitHint";

/** Only a finite number reaches the plan: an input like "1e400" (Infinity) is treated as empty, not stored. */
const finiteOrUndefined = (raw: string, parse: (v: string) => number) => {
  const value = raw ? parse(raw) : undefined;
  return value != null && Number.isFinite(value) ? value : undefined;
};

/** A strategy risk limit as shown to the person: «1%» or «1R» (the stored type code is never shown). */
export const strategyRiskText = (limit: RiskLimit) => `${limit.value}${limit.type === "percent" ? "%" : "R"}`;

/** Day limits: max risk per trade (R/%), max daily loss (R/%), max trades. */
export function PlanLimitsSection({ plan, update, strategies }: { plan: TradingPlan; update: DayPlanUpdate; strategies: Strategy[] }) {
  const { dict } = useApp();
  const problems = dayLimitProblems(plan);
  // Active strategy default risk tooltip
  const activeStrategyWithLimit = useMemo(() => {
    return strategies.find((s) => !s.archivedAt && s.riskLimit?.value != null);
  }, [strategies]);

  const handleUpdateLimits = (limitsUpdater: (prevLimits: PlanLimits) => PlanLimits) => {
    update((prev) => ({
      ...prev,
      limits: limitsUpdater(prev.limits || {}),
    }));
  };

  return (
            <div id="plan-limits" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <h4 className="font-bold text-sm text-tx">
                  {dict.journal.tradingPlan.limitsTitle}
                </h4>

                {/* Strategy Tooltip hint */}
                {activeStrategyWithLimit && (
                  <div
                    className="text-[10px] text-acc flex items-center gap-1 bg-s2/80 px-2 py-0.5 rounded border border-line"
                    title={dict.journal.tradingPlan.fromStrategy.replace(
                      "{val}",
                      strategyRiskText(activeStrategyWithLimit.riskLimit!)
                    )}
                  >
                    <Info size={11} />
                    <span>
                      {dict.journal.tradingPlan.fromStrategy.replace(
                        "{val}",
                        strategyRiskText(activeStrategyWithLimit.riskLimit!)
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {/* Max Risk per Trade */}
                <div>
                  <label className="text-mu block text-[11px] mb-1">
                    {dict.journal.tradingPlan.maxRiskPerTrade}
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      aria-label={dict.journal.tradingPlan.maxRiskPerTrade}
                      {...limitFieldProps("plan-risk-hint", problems.maxRiskPerTrade)}
                      step="any"
                      value={
                        plan.limits?.maxRiskPerTrade?.value != null
                          ? plan.limits.maxRiskPerTrade.value
                          : ""
                      }
                      onChange={(e) => {
                        const val = finiteOrUndefined(e.target.value, parseFloat);
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxRiskPerTrade: val != null
                            ? { type: prev.maxRiskPerTrade?.type || "r", value: val }
                            : undefined,
                        }));
                      }}
                      placeholder="1"
                      className="input text-xs w-full"
                    />
                    <Segmented<"r" | "percent">
                      name={dict.journal.tradingPlan.maxRiskPerTrade}
                      value={plan.limits?.maxRiskPerTrade?.type || "r"}
                      onChange={(t) => {
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxRiskPerTrade: prev.maxRiskPerTrade
                            ? { ...prev.maxRiskPerTrade, type: t }
                            : undefined,
                        }));
                      }}
                      className="w-28 flex-none"
                      options={[
                        { value: "r", label: "R", tone: "neutral" },
                        { value: "percent", label: "%", tone: "neutral" },
                      ]}
                    />
                  </div>
                  <LimitHint id="plan-risk-hint" problem={problems.maxRiskPerTrade} />
                </div>

                {/* Max Daily Loss */}
                <div>
                  <label className="text-mu block text-[11px] mb-1">
                    {dict.journal.tradingPlan.maxDailyLoss}
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      aria-label={dict.journal.tradingPlan.maxDailyLoss}
                      {...limitFieldProps("plan-loss-hint", problems.maxDailyLoss)}
                      step="any"
                      value={
                        plan.limits?.maxDailyLoss?.value != null
                          ? plan.limits.maxDailyLoss.value
                          : ""
                      }
                      onChange={(e) => {
                        const val = finiteOrUndefined(e.target.value, parseFloat);
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxDailyLoss: val != null
                            ? { type: prev.maxDailyLoss?.type || "r", value: val }
                            : undefined,
                        }));
                      }}
                      placeholder="2"
                      className="input text-xs w-full"
                    />
                    <Segmented<"r" | "percent">
                      name={dict.journal.tradingPlan.maxDailyLoss}
                      value={plan.limits?.maxDailyLoss?.type || "r"}
                      onChange={(t) => {
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxDailyLoss: prev.maxDailyLoss
                            ? { ...prev.maxDailyLoss, type: t }
                            : undefined,
                        }));
                      }}
                      className="w-28 flex-none"
                      options={[
                        { value: "r", label: "R", tone: "neutral" },
                        { value: "percent", label: "%", tone: "neutral" },
                      ]}
                    />
                  </div>
                  <LimitHint id="plan-loss-hint" problem={problems.maxDailyLoss} />
                </div>

                {/* Max Trades */}
                <div>
                  <label className="text-mu block text-[11px] mb-1">
                    {dict.journal.tradingPlan.maxTrades}
                  </label>
                  <input
                    type="number"
                    aria-label={dict.journal.tradingPlan.maxTrades}
                    {...limitFieldProps("plan-trades-hint", problems.maxTrades)}
                    value={plan.limits?.maxTrades != null ? plan.limits.maxTrades : ""}
                    onChange={(e) => {
                      const val = finiteOrUndefined(e.target.value, Number);
                      handleUpdateLimits((prev) => ({
                        ...prev,
                        maxTrades: val,
                      }));
                    }}
                    placeholder="3"
                    className="input text-xs w-full"
                  />
                  <LimitHint id="plan-trades-hint" problem={problems.maxTrades} />
                </div>
              </div>
            </div>
  );
}
