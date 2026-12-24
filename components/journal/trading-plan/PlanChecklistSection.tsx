"use client";

import React, { useState } from "react";
import { CheckSquare, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import { Checkbox } from "@/components/ui";
import { addItem, CHECKLIST_TEXT, DAILY_RULES, itemRef, removeItem, renameItem, repeatItem, rulesFull, tickItem } from "@/lib/journal/checklist";
import { formatString } from "@/lib/i18n";
import { dayMessages } from "@/lib/journal/day-messages";
import type { TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

type Props = {
  plan: TradingPlan;
  update: DayPlanUpdate;
  /** Kept by the editor so an unfinished custom item survives switching between day and week. */
  customInput: string;
  onCustomInput: (value: string) => void;
};

/** Standard and custom checklist items: toggle, add, edit and delete custom ones. The companion changes the same items. */
export function PlanChecklistSection({ plan, update, customInput, onCustomInput }: Props) {
  const { dict, lang, showToast } = useApp();
  const m = dayMessages(lang).list;
  const [editing, setEditing] = useState<{ ref: string; text: string } | null>(null);
  const handleToggleChecklist = (ref: string, done: boolean) => update((prev) => tickItem(prev, ref, done) ?? prev);
  const handleRename = () => {
    if (editing) update((prev) => renameItem(prev, editing.ref, editing.text) ?? prev);
    setEditing(null);
  };

  const handleAddCustomChecklistItem = () => {
    if (!customInput.trim()) return;
    update((prev) => addItem(prev, customInput) ?? prev);
    onCustomInput("");
  };

  const handleRepeat = (ref: string, daily: boolean) => {
    if (daily && rulesFull(plan)) return showToast(formatString(m.dailyFull, { n: DAILY_RULES }));
    update((prev) => repeatItem(prev, ref, daily) ?? prev);
  };
  const handleDeleteChecklistItem = (ref: string) => update((prev) => removeItem(prev, ref) ?? prev);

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
                  const ref = itemRef(item, idx);
                  const label = item.key
                    ? (dict.journal.tradingPlan.checklistItems?.[item.key as keyof typeof dict.journal.tradingPlan.checklistItems] || item.key)
                    : item.text || "";

                  if (editing?.ref === ref)
                    return (
                      <form key={ref} onSubmit={(e) => { e.preventDefault(); handleRename(); }} className="flex items-center gap-2 rounded-md border border-vi/60 bg-s2/60 px-3 py-1">
                        <input autoFocus aria-label={m.edit} value={editing.text} maxLength={CHECKLIST_TEXT} onChange={(e) => setEditing({ ref, text: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }} className="input min-w-0 flex-1 text-xs" />
                        <button type="submit" disabled={!editing.text.trim()} className="btn-secondary px-3 py-1.5 text-xs font-semibold">{m.save}</button>
                      </form>
                    );
                  return (
                    <div
                      key={ref}
                      className={`flex items-center justify-between gap-2 rounded-md border px-3 transition-colors ${
                        item.done ? "border-long/40 bg-long/10" : "border-line bg-s2/60 hover:border-edge"
                      }`}
                    >
                      <Checkbox label={label} checked={item.done} onChange={(done) => handleToggleChecklist(ref, done)} className="min-w-0 flex-1 [overflow-wrap:anywhere]" />

                      {!item.key && (
                        <span className="flex shrink-0">
                          <button type="button" aria-pressed={!!item.daily} aria-label={`${m.daily}: ${label}`} title={item.daily ? m.dailyOn : m.daily} onClick={() => handleRepeat(ref, !item.daily)} className={`grid h-11 w-9 place-items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi md:h-8 ${item.daily ? "text-vi" : "text-mu hover:text-tx"}`}>
                            <Repeat size={13} aria-hidden="true" />
                          </button>
                          <button type="button" aria-label={`${m.edit}: ${label}`} title={m.edit} onClick={() => setEditing({ ref, text: item.text ?? "" })} className="grid h-11 w-9 place-items-center rounded text-mu hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi md:h-8">
                            <Pencil size={13} aria-hidden="true" />
                          </button>
                          <button type="button" aria-label={`${m.remove}: ${label}`} title={m.remove} onClick={() => handleDeleteChecklistItem(ref)} className="grid h-11 w-9 place-items-center rounded text-mu hover:text-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi md:h-8">
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </span>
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
