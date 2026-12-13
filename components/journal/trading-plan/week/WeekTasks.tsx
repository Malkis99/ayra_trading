"use client";

import React, { useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import type { WeekTaskItem } from "@/lib/journal/types";
import { WEEK_PLAN_LIMITS } from "@/lib/journal/week-plan";
import { addButton, removeButton } from "./WeekTextList";

/** Editable weekly to-dos with a completion mark each. */
export function WeekTasks({ items, onChange }: { items: WeekTaskItem[]; onChange: (items: WeekTaskItem[]) => void }) {
  const { dict } = useApp(), t = dict.journal.weekPlan;
  const [draft, setDraft] = useState("");
  const full = items.length >= WEEK_PLAN_LIMITS.tasks;
  const patch = (id: string, change: Partial<WeekTaskItem>) => onChange(items.map(item => (item.id === id ? { ...item, ...change } : item)));
  const add = () => {
    const text = draft.trim().slice(0, WEEK_PLAN_LIMITS.rowText);
    if (!text || full) return;
    onChange([...items, { id: crypto.randomUUID(), text, done: false }]);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      {items.length === 0 && <p className="text-sm text-mu">{t.empty}</p>}
      {items.map((item, idx) => {
        const name = formatString(t.task, { n: idx + 1 });
        return (
          <div key={item.id} className={`flex items-center gap-2 rounded-md border pl-3 ${item.done ? "border-long/40 bg-long/10" : "border-line bg-s2/60"}`}>
            <span className="relative grid h-5 w-5 shrink-0 place-items-center">
              <input
                type="checkbox"
                checked={item.done}
                onChange={e => patch(item.id, { done: e.target.checked })}
                aria-label={formatString(t.taskDone, { task: name })}
                className="peer absolute inset-0 h-5 w-5 cursor-pointer appearance-none rounded-[6px] border-2 border-edge bg-field transition-colors checked:border-pri checked:bg-pri hover:border-mu focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
              />
              <Check size={14} strokeWidth={3} aria-hidden="true" className="pointer-events-none relative text-white opacity-0 peer-checked:opacity-100" />
            </span>
            <input
              type="text"
              value={item.text}
              maxLength={WEEK_PLAN_LIMITS.rowText}
              onChange={e => patch(item.id, { text: e.target.value.slice(0, WEEK_PLAN_LIMITS.rowText) })}
              aria-label={name}
              className={`min-h-[44px] min-w-0 flex-1 rounded bg-transparent px-1 text-base text-tx md:text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${item.done ? "text-mu line-through" : ""}`}
            />
            <button type="button" onClick={() => onChange(items.filter(other => other.id !== item.id))} aria-label={formatString(t.removeTask, { n: idx + 1 })} className={removeButton}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      <div className="flex gap-2 pt-1">
        <input
          type="text"
          value={draft}
          disabled={full}
          maxLength={WEEK_PLAN_LIMITS.rowText}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          aria-label={t.taskPlaceholder}
          placeholder={t.taskPlaceholder}
          className="input min-w-0 flex-1 text-xs"
        />
        <button type="button" disabled={full || !draft.trim()} onClick={add} aria-label={t.addTask} className={`${addButton} shrink-0`}>
          <Plus size={16} aria-hidden="true" />
          <span aria-hidden="true">{dict.journal.addBtn}</span>
        </button>
      </div>
      {full && <p className="text-xs text-mu">{formatString(t.limitReached, { max: WEEK_PLAN_LIMITS.tasks })}</p>}
    </div>
  );
}
