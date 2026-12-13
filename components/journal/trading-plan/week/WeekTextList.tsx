"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatString } from "@/lib/i18n";

type Props = {
  items: string[];
  onChange: (items: string[]) => void;
  limit: number;
  maxLength: number;
  itemLabel: string; // «Цель {n}»
  removeLabel: string; // «Удалить цель {n}»
  addLabel: string;
  placeholder: string;
  emptyText: string;
  limitText: string;
};

export const removeButton = "inline-grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded text-mu hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi";
export const addButton = "btn-ghost flex items-center gap-1.5 text-xs font-medium text-acc disabled:cursor-not-allowed disabled:opacity-50";

/** A numbered list of short texts (goals, priorities). */
export function WeekTextList({ items, onChange, limit, maxLength, itemLabel, removeLabel, addLabel, placeholder, emptyText, limitText }: Props) {
  const full = items.length >= limit;
  return (
    <div className="space-y-2">
      {items.length === 0 && <p className="text-sm text-mu">{emptyText}</p>}
      {items.map((item, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <span className="w-5 shrink-0 text-xs font-bold text-mu" aria-hidden="true">{idx + 1}.</span>
          <input
            type="text"
            value={item}
            maxLength={maxLength}
            onChange={e => onChange(items.map((v, i) => (i === idx ? e.target.value.slice(0, maxLength) : v)))}
            aria-label={formatString(itemLabel, { n: idx + 1 })}
            placeholder={placeholder}
            className="input min-w-0 flex-1 text-xs"
          />
          <button type="button" onClick={() => onChange(items.filter((_, i) => i !== idx))} aria-label={formatString(removeLabel, { n: idx + 1 })} className={removeButton}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={full} onClick={() => onChange([...items, ""])} className={addButton}>
          <Plus size={16} aria-hidden="true" />
          <span>{addLabel}</span>
        </button>
        {full && <span className="text-xs text-mu">{formatString(limitText, { max: limit })}</span>}
      </div>
    </div>
  );
}
