"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import type { PlanLevelItem, TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

/** Key levels (max 12): instrument, price, label. */
export function PlanLevelsSection({ plan, update }: { plan: TradingPlan; update: DayPlanUpdate }) {
  const { dict } = useApp();
  const handleAddLevel = () => {
    if (plan.levels.length >= 12) return;
    update((prev) => ({
      ...prev,
      levels: [...prev.levels, { instrument: "", price: undefined, label: "" }],
    }));
  };

  const handleUpdateLevel = <K extends keyof PlanLevelItem>(index: number, field: K, value: PlanLevelItem[K]) => {
    update((prev) => {
      const nextLevels = [...prev.levels];
      nextLevels[index] = { ...nextLevels[index], [field]: value };
      return { ...prev, levels: nextLevels };
    });
  };

  const handleDeleteLevel = (index: number) => {
    update((prev) => ({
      ...prev,
      levels: prev.levels.filter((_, i) => i !== index),
    }));
  };

  return (
            <div id="plan-levels" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-sm text-tx">
                    {dict.journal.tradingPlan.levelsTitle}
                  </h4>
                  <span className="text-[10px] text-mu font-semibold">
                    ({plan.levels.length}/12)
                  </span>
                </div>
                {plan.levels.length < 12 && (
                  <button
                    onClick={handleAddLevel}
                    className="btn-ghost text-xs py-1 px-2.5 flex items-center gap-1 font-medium"
                  >
                    <Plus size={13} />
                    <span>{dict.journal.addBtn}</span>
                  </button>
                )}
              </div>

              {plan.levels.length === 0 ? (
                <p className="text-xs text-mu py-3 text-center italic">
                  {dict.journal.tradingPlan.noLevelsHint}
                </p>
              ) : (
                <div className="space-y-2">
                  {plan.levels.map((lvl, idx) => (
                    // Phone and the half-width desktop card: instrument + price, then label + delete. Wide card: one row.
                    // DOM order matches the visual order, so Tab goes instrument → price → label → delete.
                    // A thin separator keeps each two-line level visually together.
                    <div key={idx} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 border-b border-line/40 pb-2 text-xs last:border-0 last:pb-0 sm:grid-cols-[7.5rem_7.5rem_minmax(0,1fr)_auto] sm:border-0 sm:pb-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:border-b lg:pb-2 lg:last:border-0 lg:last:pb-0 xl:grid-cols-[7.5rem_7.5rem_minmax(0,1fr)_auto] xl:border-0 xl:pb-0">
                      <input
                        type="text"
                        value={lvl.instrument || ""}
                        onChange={(e) => handleUpdateLevel(idx, "instrument", e.target.value.toUpperCase())}
                        placeholder={dict.journal.tradingPlan.instrumentPlaceholder}
                        className="input text-xs uppercase font-bold w-full placeholder:normal-case placeholder:font-normal"
                      />
                      <input
                        type="number"
                        step="any"
                        value={lvl.price != null ? lvl.price : ""}
                        onChange={(e) =>
                          handleUpdateLevel(
                            idx,
                            "price",
                            e.target.value ? parseFloat(e.target.value) : undefined
                          )
                        }
                        placeholder={dict.journal.tradingPlan.pricePlaceholder}
                        className="input text-xs w-full"
                      />
                      <input
                        type="text"
                        value={lvl.label || ""}
                        onChange={(e) => handleUpdateLevel(idx, "label", e.target.value.slice(0, 80))}
                        placeholder={dict.journal.tradingPlan.labelPlaceholder}
                        className="input text-xs w-full col-span-2 sm:col-span-1 lg:col-span-2 xl:col-span-1"
                      />
                      <button
                        onClick={() => handleDeleteLevel(idx)}
                        className="text-mu hover:text-rose-400 p-1 justify-self-end"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
  );
}
