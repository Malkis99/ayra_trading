"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/context";
import { Button, DateTimePicker, Segmented } from "@/components/ui";
import type { PlanWriteState as PlanSaveState } from "@/lib/journal/plan-persistence";
import styles from "../TradingPlan.module.css";

type Props = {
  mode: "day" | "week";
  onModeChange: (mode: "day" | "week") => void;
  saveStatus: PlanSaveState;
  onRetry: () => void;
  dayStr: string;
  onPickDay: (value: string) => void;
  onPrevDay: () => void;
  onTodayDay: () => void;
  onNextDay: () => void;
  mondayStr: string;
  onPrevWeek: () => void;
  onThisWeek: () => void;
  onNextWeek: () => void;
};

/** Day/week switch, save status and the date or week navigator. */
export function PlanToolbar({ mode, onModeChange, saveStatus, onRetry, dayStr, onPickDay, onPrevDay, onTodayDay, onNextDay, mondayStr, onPrevWeek, onThisWeek, onNextWeek }: Props) {
  const { dict } = useApp();
  return (
      <div className={styles.toolbar}>
        <div className="flex items-center gap-2">
          <Segmented name={dict.journal.tradingPlan.dayTab} value={mode} onChange={onModeChange} options={[
            { value: "day" as const, label: dict.journal.tradingPlan.dayTab, tone: "accent" },
            { value: "week" as const, label: dict.journal.tradingPlan.weekTab, tone: "accent" },
          ]} />
          <span role="status" aria-live="polite" className={saveStatus === "error" ? "text-danger text-xs" : "text-mu text-xs"} data-testid="plan-save-status">{dict.journal.planWorkspace[saveStatus]}</span>
          {saveStatus === "error" && <Button size="sm" variant="secondary" onClick={onRetry}>{dict.journal.planWorkspace.retry}</Button>}
        </div>

        {/* Date Selector */}
        {mode === "day" ? (
          <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
            <button
              onClick={onPrevDay}
              className="btn-ghost p-1.5 text-mu hover:text-tx"
              title={dict.journal.prevBtn}
              aria-label={dict.journal.prevBtn}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={onTodayDay}
              className="btn-secondary py-1 px-2.5 text-xs font-semibold"
            >
              {dict.journal.today}
            </button>
            <DateTimePicker
              mode="date"
              showNow={false}
              value={dayStr}
              onChange={value => { if (value) onPickDay(value); }}
              className="min-w-0 flex-1 sm:w-48"
              label={dict.journal.planWorkspace.date}
            />
            <button
              onClick={onNextDay}
              className="btn-ghost p-1.5 text-mu hover:text-tx"
              title={dict.journal.nextBtn}
              aria-label={dict.journal.nextBtn}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
            <button
              aria-label={dict.journal.prevBtn}
              onClick={onPrevWeek}
              className="btn-ghost p-1.5 text-mu hover:text-tx"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={onThisWeek}
              className="btn-secondary py-1 px-2.5 text-xs font-semibold"
            >
              {dict.journal.tradingPlan.thisWeek}
            </button>
            <span className="text-xs font-bold text-tx px-2">
              {mondayStr}
            </span>
            <button
              aria-label={dict.journal.nextBtn}
              onClick={onNextWeek}
              className="btn-ghost p-1.5 text-mu hover:text-tx"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
  );
}
