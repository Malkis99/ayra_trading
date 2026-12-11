"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../cn";
import { Field, LabelAction, describedBy, fieldClasses, useFormsText } from "./field";
import { Popover, useOutsideClose } from "./popover";
import { civilDateKey, civilDateTime, parseCivilDateTime, validTimePart } from "@/lib/date-time-input";

/** Local date/time strings in the same format as <input type="datetime-local">: "YYYY-MM-DDTHH:mm" / "YYYY-MM-DD". */
const pad = (n: number) => String(n).padStart(2, "0");
export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toLocalDateTime = (d: Date) => `${toDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const parse = parseCivilDateTime;
const addDays = (d: Date, n: number) => { const next = new Date(d); next.setUTCDate(next.getUTCDate() + n); return next; };
const addMonths = (d: Date, n: number) => {
  const target = new Date(d); target.setUTCDate(1); target.setUTCMonth(target.getUTCMonth() + n);
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), last));
  return target;
};

export type DateTimePickerProps = {
  value: string;
  onChange: (value: string) => void;
  mode?: "datetime" | "date";
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  optional?: boolean;
  placeholder?: string;
  /** Shows "Now" next to the label. */
  showNow?: boolean;
  /** Reference civil day for date-only calendars (for example, the profile timezone). */
  todayDate?: string;
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  id?: string;
  "data-testid"?: string;
  /** Optional shared in-flow panel host: date fields stay aligned and calendars cannot overlap. */
  panelContainer?: React.RefObject<HTMLDivElement>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onValidityChange?: (valid: boolean) => void;
  /** Actual instant of an explicit Now action, for consumers that preserve DST fold/seconds provenance. */
  onNow?: (instant: Date) => void;
};

/** Custom date (and time) picker: dark popover calendar with keyboard navigation, no native grey widget. */
export function DateTimePicker({
  value,
  onChange,
  mode = "datetime",
  label,
  hint,
  error,
  optional,
  placeholder,
  showNow = true,
  todayDate,
  clearable,
  disabled,
  className,
  id: idProp,
  "data-testid": testId,
  panelContainer,
  open: controlledOpen,
  onOpenChange,
  onValidityChange,
  onNow,
}: DateTimePickerProps) {
  const { t, lang } = useFormsText();
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  const autoId = useId();
  const id = idProp ?? autoId;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const selected = parse(value);
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = useCallback((next: boolean) => { setLocalOpen(next); onOpenChange?.(next); }, [onOpenChange]);
  const nowCivil = () => (mode === "date" && todayDate ? parse(todayDate) : null) ?? parse(toLocalDateTime(new Date()))!;
  const [cursor, setCursor] = useState<Date>(() => selected ?? nowCivil());
  const [timeDraft, setTimeDraft] = useState({ h: selected ? pad(selected.getUTCHours()) : "", m: selected ? pad(selected.getUTCMinutes()) : "" });
  const [timeInvalid, setTimeInvalid] = useState(false);
  const editing = useRef<"h" | "m" | null>(null);
  const lastEmitted = useRef<string | null>(null);
  const validityCallback = useRef(onValidityChange); validityCallback.current = onValidityChange;
  useEffect(() => {
    const date = parse(value);
    setTimeDraft(prev => ({
      h: lastEmitted.current === value && (timeInvalid || editing.current === "h") ? prev.h : date ? pad(date.getUTCHours()) : "",
      m: lastEmitted.current === value && (timeInvalid || editing.current === "m") ? prev.m : date ? pad(date.getUTCMinutes()) : "",
    }));
    if (lastEmitted.current !== value) { setTimeInvalid(false); validityCallback.current?.(true); }
    // Synchronize external values, never reformat an in-progress digit draft on an unrelated render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const weekStartsOn = lang === "ru" ? 1 : 0;

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, [setOpen]);
  const closeNoFocus = useCallback(() => close(false), [close]);
  useOutsideClose([triggerRef, panelRef], open && !panelContainer, closeNoFocus);
  useEffect(() => {
    if (!open || !panelContainer) return;
    const outside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) closeNoFocus();
    };
    document.addEventListener("click", outside);
    return () => document.removeEventListener("click", outside);
  }, [open, panelContainer, closeNoFocus]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      // A fast pointer/keyboard user may already be editing time before this frame runs.
      if (panelRef.current?.contains(document.activeElement)) return;
      gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const emit = (d: Date) => {
    const next = mode === "date" ? civilDateKey(d) : civilDateTime(d);
    lastEmitted.current = next; onChange(next);
  };

  const selectDay = (day: Date) => {
    const base = selected ?? nowCivil();
    const next = new Date(day); next.setUTCHours(base.getUTCHours(), base.getUTCMinutes());
    emit(next);
    setCursor(next);
    if (mode === "date") close();
  };

  const setNow = () => {
    const instant = new Date();
    const now = mode === "date" ? nowCivil() : parse(toLocalDateTime(instant))!;
    onNow?.(instant);
    setTimeInvalid(false); onValidityChange?.(true);
    setTimeDraft({ h: pad(now.getUTCHours()), m: pad(now.getUTCMinutes()) });
    emit(now);
    setCursor(now);
  };

  const monthLabel = useMemo(
    () => new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" }).format(cursor),
    [cursor, locale]
  );
  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2024, 0, 7 + ((i + weekStartsOn) % 7)))));
  }, [locale, weekStartsOn]);

  const days = useMemo(() => {
    const first = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1));
    const offset = (first.getUTCDay() - weekStartsOn + 7) % 7;
    const start = addDays(first, -offset);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [cursor, weekStartsOn]);

  const display = selected
    ? new Intl.DateTimeFormat(locale, {
        timeZone: "UTC",
        hourCycle: "h23",
        day: "numeric",
        month: "short",
        year: "numeric",
        ...(mode === "datetime" ? { hour: "2-digit", minute: "2-digit" } : {}),
      }).format(selected)
    : null;
  const todayKey = civilDateKey(nowCivil());
  const selectedKey = selected ? civilDateKey(selected) : null;
  const dayFmt = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, () => Date> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
      Home: () => addDays(cursor, -((cursor.getUTCDay() - weekStartsOn + 7) % 7)),
      End: () => addDays(cursor, 6 - ((cursor.getUTCDay() - weekStartsOn + 7) % 7)),
    };
    if (moves[e.key]) {
      e.preventDefault();
      const next = moves[e.key]();
      setCursor(next);
      const from = document.activeElement;
      requestAnimationFrame(() => {
        if (document.activeElement !== from && document.activeElement !== document.body) return;
        gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
      });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectDay(cursor);
    }
  };

  const onPanelKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  const setTimePart = (part: "h" | "m", raw: string) => {
    const draft = { ...timeDraft, [part]: raw }; setTimeDraft(draft);
    const valid = validTimePart(draft.h, "h") && validTimePart(draft.m, "m");
    setTimeInvalid(!valid); onValidityChange?.(valid);
    if (valid && selected) {
      const next = new Date(selected); next.setUTCHours(Number(draft.h), Number(draft.m)); emit(next);
    }
  };

  const timeField = (part: "h" | "m") => {
    const v = timeDraft[part];
    return (
      <input
        type="text"
        inputMode="numeric"
        maxLength={2}
        aria-label={part === "h" ? t.hours : t.minutes}
        value={v}
        disabled={!selected}
        aria-invalid={timeInvalid || undefined}
        onFocus={() => { editing.current = part; }}
        onBlur={() => {
          editing.current = null;
          if (validTimePart(v, part)) setTimeDraft(prev => ({ ...prev, [part]: pad(Number(v)) }));
        }}
        placeholder="--"
        onChange={(e) => setTimePart(part, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const max = part === "h" ? 24 : 60;
            const cur = validTimePart(v, part) ? Number(v) : 0;
            setTimePart(part, String((cur + (e.key === "ArrowUp" ? 1 : -1) + max) % max));
          } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault(); e.stopPropagation();
            if (validTimePart(v, part)) setTimeDraft(prev => ({ ...prev, [part]: pad(Number(v)) }));
          }
        }}
        className="h-11 w-14 rounded-md border border-edge bg-field text-center text-base font-semibold tabular-nums text-tx focus:border-vi focus:outline-none focus:ring-2 focus:ring-vi/30"
      />
    );
  };

  const panel = (
<div className="space-y-3 overflow-y-auto p-3" onKeyDown={onPanelKeyDown}>
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label={t.prevMonth}
              onClick={() => setCursor(addMonths(cursor, -1))}
              className="grid h-10 w-10 place-items-center rounded-md text-mu hover:bg-s2 hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <div className="text-sm font-semibold capitalize text-tx" aria-live="polite">
              {monthLabel}
            </div>
            <button
              type="button"
              aria-label={t.nextMonth}
              onClick={() => setCursor(addMonths(cursor, 1))}
              className="grid h-10 w-10 place-items-center rounded-md text-mu hover:bg-s2 hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>

          <div ref={gridRef} role="grid" aria-label={monthLabel} onKeyDown={onGridKeyDown}>
            <div role="row" className="grid grid-cols-7">
              {weekdayLabels.map((w) => (
                <div key={w} role="columnheader" className="py-1 text-center text-xs font-medium capitalize text-mu">
                  {w}
                </div>
              ))}
            </div>
            {Array.from({ length: 6 }, (_, week) => (
              <div role="row" key={week} className="grid grid-cols-7">
                {days.slice(week * 7, week * 7 + 7).map((d) => {
                  const key = civilDateKey(d);
                  const inMonth = d.getUTCMonth() === cursor.getUTCMonth();
                  const isSelected = key === selectedKey;
                  const isCursor = key === civilDateKey(cursor);
                  return (
                    <div role="gridcell" key={key} aria-selected={isSelected}>
                      <button
                        type="button"
                        tabIndex={isCursor ? 0 : -1}
                        aria-label={dayFmt.format(d)}
                        aria-current={key === todayKey ? "date" : undefined}
                        data-date={key}
                        onClick={() => selectDay(d)}
                        className={cn(
                          "mx-auto grid h-9 w-full max-w-10 place-items-center rounded-full text-sm tabular-nums transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi",
                          isSelected
                            ? "bg-pri font-semibold text-white"
                            : key === todayKey
                            ? "border border-vi text-tx hover:bg-s2"
                            : inMonth
                            ? "text-tx hover:bg-s2"
                            : "text-mu/50 hover:bg-s2"
                        )}
                      >
                        {d.getUTCDate()}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {mode === "datetime" && (
            <div className="flex items-center justify-between border-t border-line pt-3">
              <span className="text-sm font-medium text-mu">{t.time}</span>
              <div className="flex items-center gap-1.5">
                {timeField("h")}
                <span className="font-semibold text-mu">:</span>
                {timeField("m")}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
            <div className="flex gap-1">
              <button type="button" onClick={setNow} className="min-h-[40px] rounded-md px-3 text-sm font-semibold text-vi hover:bg-vi/10">
                {mode === "date" ? t.today : t.now}
              </button>
              {clearable && value && (
                <button
                  type="button"
                  onClick={() => {
                    setTimeInvalid(false); onValidityChange?.(true); onChange("");
                    close();
                  }}
                  className="min-h-[40px] rounded-md px-3 text-sm text-mu hover:bg-s2 hover:text-tx"
                >
                  {t.clear}
                </button>
              )}
            </div>
            <button type="button" disabled={timeInvalid} onClick={() => close()} className="min-h-[40px] rounded-md bg-pri disabled:opacity-50 px-4 text-sm font-semibold text-white hover:bg-[#5d3fa3]">
              {t.done}
            </button>
          </div>
        </div>
  );


  const visibleError = error || (timeInvalid ? t.invalidTime : value && !selected ? t.invalidDateTime : undefined);
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={visibleError}
      optional={optional}
      className={className}
      labelAction={showNow && !disabled ? <LabelAction onClick={setNow}>{t.now}</LabelAction> : undefined}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={describedBy(id, hint, visibleError)}
        data-invalid={Boolean(visibleError) || undefined}
        data-testid={testId}
        data-value={value}
        disabled={disabled}
        onClick={() => {
          if (open) return close();
          setCursor(selected ?? nowCivil());
          setOpen(true);
        }}
        className={fieldClasses({ invalid: Boolean(error || timeInvalid || (value && !selected)), className: cn("flex items-center gap-2 text-left", open && "border-vi ring-2 ring-vi/30") })}
      >
        <CalendarDays size={16} aria-hidden="true" className="shrink-0 text-mu" />
        <span className={cn("flex-1 truncate", display ? "text-tx" : "text-mu/70")}>{display ?? placeholder ?? t.pickDate}</span>
      </button>

      {panelContainer ? open && panelContainer.current && createPortal(
        <div ref={panelRef} role="dialog" aria-label={typeof label === "string" ? label : t.pickDate} className="rounded-md border border-edge bg-s1">{panel}</div>, panelContainer.current
      ) : <Popover anchor={triggerRef} open={open} panelRef={panelRef} minWidth={300} preferredHeight={480} role="dialog" aria-label={typeof label === "string" ? label : t.pickDate}>{panel}</Popover>}

    </Field>
  );
}
