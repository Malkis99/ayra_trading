"use client";

import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { INSTRUMENT_AUTOCOMPLETE } from "@/lib/journal/types";
import { WEEK_PLAN_LIMITS, normalizeWeekInstrument } from "@/lib/journal/week-plan";
import { addButton } from "./WeekTextList";

/** Instruments to watch this week: chips with the existing autocomplete; nothing is required. */
export function WeekInstruments({ items, onChange }: { items: string[]; onChange: (items: string[]) => void }) {
  const { dict } = useApp(), t = dict.journal.weekPlan;
  const [draft, setDraft] = useState("");
  const full = items.length >= WEEK_PLAN_LIMITS.instruments;
  const add = () => {
    const value = normalizeWeekInstrument(draft);
    if (!value || full) return;
    if (!items.includes(value)) onChange([...items, value]);
    setDraft("");
  };
  return (
    <div className="space-y-3">
      {items.length === 0 ? <p className="text-sm text-mu">{t.empty}</p> : (
        <ul className="flex flex-wrap gap-2" aria-label={t.instruments}>
          {items.map(name => (
            <li key={name} className="flex min-w-0 max-w-full items-center gap-1 rounded-full border border-line bg-s2/60 pl-3 text-xs font-bold text-tx">
              <span className="min-w-0 truncate">{name}</span>
              <button type="button" onClick={() => onChange(items.filter(item => item !== name))} aria-label={formatString(t.removeInstrument, { name })} className="inline-grid h-9 w-9 shrink-0 place-items-center rounded-full text-mu hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          disabled={full}
          maxLength={WEEK_PLAN_LIMITS.instrument + 10}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          aria-label={t.instrumentInput}
          placeholder={t.instrumentPlaceholder}
          list="week-instrument-list"
          className="input min-w-0 flex-1 text-xs uppercase font-bold placeholder:normal-case placeholder:font-normal"
        />
        <datalist id="week-instrument-list">
          {INSTRUMENT_AUTOCOMPLETE.map(inst => <option key={inst} value={inst} />)}
        </datalist>
        <button type="button" disabled={full || !normalizeWeekInstrument(draft)} onClick={add} aria-label={t.addInstrument} className={`${addButton} shrink-0`}>
          <Plus size={16} aria-hidden="true" />
          <span aria-hidden="true">{dict.journal.addBtn}</span>
        </button>
      </div>
      {full && <p className="text-xs text-mu">{formatString(t.limitReached, { max: WEEK_PLAN_LIMITS.instruments })}</p>}
    </div>
  );
}
