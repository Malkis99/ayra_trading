"use client";

import React from "react";
import { CheckSquare, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import { Checkbox } from "@/components/ui";
import type { TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

type Props = {
  plan: TradingPlan;
  update: DayPlanUpdate;
  /** Kept by the editor so an unfinished custom item survives switching between day and week. */
  customInput: string;
  onCustomInput: (value: string) => void;
};

/** Standard and custom checklist items: toggle, add, delete custom ones. */
export function PlanChecklistSection({ plan, update, customInput, onCustomInput }: Props) {
  const { dict } = useApp();
  const handleToggleChecklist = (index: number) => {
    update((prev) => {
      const nextList = [...prev.checklist];
      nextList[index] = { ...nextList[index], done: !nextList[index].done };
      return { ...prev, checklist: nextList };
    });
  };

  const handleAddCustomChecklistItem = () => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    update((prev) => ({
      ...prev,
      checklist: [...prev.checklist, { id: crypto.randomUUID(), text: trimmed.slice(0, 80), done: false }],
    }));
    onCustomInput("");
  };

  const handleDeleteChecklistItem = (index: number) => {
    update((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((_, i) => i !== index),
    }));
  };

  return (
            <div id="plan-checklist" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line lg:col-span-2">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <CheckSquare size={16} className="text-vi" />
                  <h4 className="font-bold text-sm text-tx">
                    {dict.journal.tradingPlan.checklistTitle}
                  </h4>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                {plan.checklist.map((item, idx) => {
                  const label = item.key
                    ? (dict.journal.tradingPlan.checklistItems?.[item.key as keyof typeof dict.journal.tradingPlan.checklistItems] || item.key)
                    : item.text || "";

                  return (
                    <div
                      key={idx}
                      className={`flex items-center justify-between gap-2 rounded-md border px-3 transition-colors ${
                        item.done ? "border-long/40 bg-long/10" : "border-line bg-s2/60 hover:border-edge"
                      }`}
                    >
                      <Checkbox label={label} checked={item.done} onChange={() => handleToggleChecklist(idx)} className="min-w-0 flex-1 [overflow-wrap:anywhere]" />

                      {!item.key && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteChecklistItem(idx);
                          }}
                          className="shrink-0 text-mu hover:text-rose-400 p-1"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add Custom Item */}
              <div className="flex gap-2 pt-2 border-t border-line/40">
                <input
                  type="text"
                  value={customInput}
                  onChange={(e) => onCustomInput(e.target.value)}
                  placeholder={dict.journal.tradingPlan.customChecklistPlaceholder}
                  className="input text-xs flex-1"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomChecklistItem();
                    }
                  }}
                />
                <button
                  onClick={handleAddCustomChecklistItem}
                  className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1 font-semibold"
                >
                  <Plus size={14} />
                  <span>{dict.journal.addBtn}</span>
                </button>
              </div>
            </div>
  );
}
