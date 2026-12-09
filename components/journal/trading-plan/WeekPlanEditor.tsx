"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import type { WeekPlan } from "@/lib/journal/types";
import type { WeekPlanUpdate } from "./types";

/** Week plan: up to 3 goals, focus and summary. */
export function WeekPlanEditor({ plan, update }: { plan: WeekPlan; update: WeekPlanUpdate }) {
  const { dict } = useApp();
  const handleAddWeekGoal = () => {
    if (plan.goals.length >= 3) return;
    update((prev) => ({
      ...prev,
      goals: [...prev.goals, ""],
    }));
  };

  const handleUpdateWeekGoal = (index: number, val: string) => {
    update((prev) => {
      const nextGoals = [...prev.goals];
      nextGoals[index] = val.slice(0, 120);
      return { ...prev, goals: nextGoals };
    });
  };

  const handleDeleteWeekGoal = (index: number) => {
    update((prev) => ({
      ...prev,
      goals: prev.goals.filter((_, i) => i !== index),
    }));
  };

  return (
        <div className="card p-5 space-y-4 border border-line">
          <div className="flex justify-between items-center border-b border-line pb-3">
            <h4 className="font-serif font-bold text-base text-tx">
              {dict.journal.tradingPlan.weekPlanTitle}
            </h4>
          </div>

          {/* Week Goals (Up to 3) */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-tx">
                {dict.journal.tradingPlan.weekGoalsUpTo3}
              </label>
              {plan.goals.length < 3 && (
                <button
                  onClick={handleAddWeekGoal}
                  className="btn-ghost text-xs py-1 px-2.5 flex items-center gap-1 font-medium text-acc"
                >
                  <Plus size={13} />
                  <span>{dict.journal.addBtn}</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {plan.goals.map((goal, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-xs font-bold text-mu w-5">{idx + 1}.</span>
                  <input
                    type="text"
                    value={goal}
                    onChange={(e) => handleUpdateWeekGoal(idx, e.target.value)}
                    placeholder={dict.journal.tradingPlan.weekGoalPlaceholder}
                    className="input text-xs flex-1"
                  />
                  {plan.goals.length > 1 && (
                    <button
                      onClick={() => handleDeleteWeekGoal(idx)}
                      className="text-mu hover:text-rose-400 p-1"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Week Focus */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-tx block">
              {dict.journal.tradingPlan.weekFocusLabel}
            </label>
            <input
              type="text"
              value={plan.focus || ""}
              onChange={(e) =>
                update((prev) => ({ ...prev, focus: e.target.value.slice(0, 200) }))
              }
              placeholder={dict.journal.tradingPlan.weekFocusPlaceholder}
              className="input text-xs w-full"
            />
          </div>

          {/* Week Summary */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-tx block">
              {dict.journal.tradingPlan.weekSummaryLabel}
            </label>
            <textarea
              value={plan.summary || ""}
              onChange={(e) =>
                update((prev) => ({ ...prev, summary: e.target.value.slice(0, 500) }))
              }
              maxLength={500}
              rows={4}
              placeholder={dict.journal.tradingPlan.weekSummaryPlaceholder}
              className="input text-xs w-full"
            />
          </div>
        </div>
  );
}
