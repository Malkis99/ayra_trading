"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import type { PlanEventItem, TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

/** The person's own list of events for the day (max 8): time and text. */
export function PlanEventsSection({ plan, update }: { plan: TradingPlan; update: DayPlanUpdate }) {
  const { dict } = useApp();
  const handleAddEvent = () => {
    if (plan.events.length >= 8) return;
    update((prev) => ({
      ...prev,
      events: [...prev.events, { time: "", text: "" }],
    }));
  };

  const handleUpdateEvent = <K extends keyof PlanEventItem>(index: number, field: K, value: PlanEventItem[K]) => {
    update((prev) => {
      const nextEvents = [...prev.events];
      nextEvents[index] = { ...nextEvents[index], [field]: value };
      return { ...prev, events: nextEvents };
    });
  };

  const handleDeleteEvent = (index: number) => {
    update((prev) => ({
      ...prev,
      events: prev.events.filter((_, i) => i !== index),
    }));
  };

  return (
            <div id="plan-events" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-sm text-tx">
                    {dict.journal.tradingPlan.eventsTitle}
                  </h4>
                  <span className="text-[10px] text-mu font-semibold">
                    ({plan.events.length}/8)
                  </span>
                </div>
                {plan.events.length < 8 && (
                  <button
                    onClick={handleAddEvent}
                    className="btn-ghost text-xs py-1 px-2.5 flex items-center gap-1 font-medium"
                  >
                    <Plus size={13} />
                    <span>{dict.journal.addBtn}</span>
                  </button>
                )}
              </div>

              {plan.events.length === 0 ? (
                <p className="text-xs text-mu py-3 text-center italic">
                  {dict.journal.tradingPlan.noEventsHint}
                </p>
              ) : (
                <div className="space-y-2">
                  {plan.events.map((evt, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs">
                      <input
                        type="text"
                        value={evt.time || ""}
                        onChange={(e) => handleUpdateEvent(idx, "time", e.target.value)}
                        placeholder="15:30"
                        className="input text-xs w-20 flex-none"
                      />
                      <input
                        type="text"
                        value={evt.text || ""}
                        onChange={(e) => handleUpdateEvent(idx, "text", e.target.value.slice(0, 120))}
                        placeholder={dict.journal.tradingPlan.eventTextPlaceholder}
                        className="input text-xs flex-1"
                      />
                      <button
                        onClick={() => handleDeleteEvent(idx)}
                        className="text-mu hover:text-rose-400 p-1"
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
