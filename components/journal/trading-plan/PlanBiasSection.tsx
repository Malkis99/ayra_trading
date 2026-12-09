"use client";

import React from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import { INSTRUMENT_AUTOCOMPLETE, type PlanBiasItem, type TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

/** Daily bias rows (max 8): instrument, direction chosen by the person, short note. */
export function PlanBiasSection({ plan, update }: { plan: TradingPlan; update: DayPlanUpdate }) {
  const { dict } = useApp();
  const handleAddBias = () => {
    if (plan.bias.length >= 8) return;
    update((prev) => ({
      ...prev,
      // an empty row: the person chooses the instrument and the direction (owner decision for QH-6.3)
      bias: [...prev.bias, { instrument: "", note: "" }],
    }));
  };

  const handleUpdateBias = <K extends keyof PlanBiasItem>(index: number, field: K, value: PlanBiasItem[K]) => {
    update((prev) => {
      const nextBias = [...prev.bias];
      nextBias[index] = { ...nextBias[index], [field]: value };
      return { ...prev, bias: nextBias };
    });
  };

  const handleDeleteBias = (index: number) => {
    update((prev) => ({
      ...prev,
      bias: prev.bias.filter((_, i) => i !== index),
    }));
  };

  return (
            <div id="plan-bias" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-vi" />
                  <h4 className="font-bold text-sm text-tx">
                    {dict.journal.tradingPlan.biasTitle}
                  </h4>
                  <span className="text-[10px] text-mu font-semibold">
                    ({plan.bias.length}/8)
                  </span>
                </div>
                {plan.bias.length < 8 && (
                  <button
                    onClick={handleAddBias}
                    className="btn-ghost text-xs py-1 px-2.5 flex items-center gap-1 font-medium"
                  >
                    <Plus size={13} />
                    <span>{dict.journal.addBtn}</span>
                  </button>
                )}
              </div>

              {plan.bias.length === 0 ? (
                <p className="text-xs text-mu py-3 text-center italic">
                  {dict.journal.tradingPlan.noBiasHint}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {plan.bias.map((bItem, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-s2/60 border border-line rounded-xl space-y-2 text-xs"
                    >
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                        <input
                          type="text"
                          value={bItem.instrument}
                          onChange={(e) =>
                            handleUpdateBias(idx, "instrument", e.target.value.toUpperCase())
                          }
                          placeholder="EURUSD, BTCUSD..."
                          className="input text-xs uppercase font-bold w-full sm:w-32"
                          list="bias-inst-list"
                        />
                        <datalist id="bias-inst-list">
                          {INSTRUMENT_AUTOCOMPLETE.map((inst) => (
                            <option key={inst} value={inst} />
                          ))}
                        </datalist>

                        <div className="flex rounded-lg border border-line bg-s1 p-0.5 text-[11px] font-semibold w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={() => handleUpdateBias(idx, "direction", "bullish")}
                            className={`flex-1 sm:flex-none px-2.5 py-1 rounded transition-colors ${
                              bItem.direction === "bullish"
                                ? "bg-emerald-500/20 text-emerald-400 font-bold"
                                : "text-mu hover:text-tx"
                            }`}
                          >
                            {dict.journal.overview.bias.bullish}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateBias(idx, "direction", "bearish")}
                            className={`flex-1 sm:flex-none px-2.5 py-1 rounded transition-colors ${
                              bItem.direction === "bearish"
                                ? "bg-rose-500/20 text-rose-400 font-bold"
                                : "text-mu hover:text-tx"
                            }`}
                          >
                            {dict.journal.overview.bias.bearish}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateBias(idx, "direction", "neutral")}
                            className={`flex-1 sm:flex-none px-2.5 py-1 rounded transition-colors ${
                              bItem.direction === "neutral"
                                ? "bg-amber-500/20 text-amber-300 font-bold"
                                : "text-mu hover:text-tx"
                            }`}
                          >
                            {dict.journal.overview.bias.neutral}
                          </button>
                        </div>
                        {!bItem.direction && (
                          <span className="text-[11px] text-mu" data-testid="bias-direction-empty">
                            {dict.journal.tradingPlan.directionNotChosen}
                          </span>
                        )}

                        <button
                          onClick={() => handleDeleteBias(idx)}
                          className="text-mu hover:text-rose-400 p-1 self-end sm:self-auto"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={bItem.note || ""}
                        onChange={(e) => handleUpdateBias(idx, "note", e.target.value.slice(0, 200))}
                        placeholder={dict.journal.tradingPlan.biasNotePlaceholder}
                        className="input text-xs w-full text-mu"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
  );
}
