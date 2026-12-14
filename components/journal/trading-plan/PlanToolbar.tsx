"use client";

import React from "react";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { useApp } from "@/lib/context";
import { Button, DateTimePicker, Segmented } from "@/components/ui";
import type { PlanWriteState as PlanSaveState } from "@/lib/journal/plan-persistence";
import { tryAddDaysToKey } from "@/lib/day-key";
import { validWeekStart } from "@/lib/journal/week-plan";
import { validPlanDate } from "@/lib/journal/plan-validation";
import { formatPlanRange } from "@/lib/journal/plan-date-format";
import { ReportDisclosure, ReportPopup } from "../ReportsUI";
import styles from "../TradingPlan.module.css";

type Props = {
  mode: "day" | "week";
  onModeChange: (mode: "day" | "week") => void;
  saveStatus: PlanSaveState;
  onRetry: () => void;
  dayStr: string;
  todayStr?: string;
  onPickDay: (value: string) => void;
  onPrevDay: () => void;
  onTodayDay: () => void;
  onNextDay: () => void;
  mondayStr: string;
  onPrevWeek: () => void;
  onThisWeek: () => void;
  onNextWeek: () => void;
  actions?: React.ReactNode;
};

/** One presentation for day/week navigation; callbacks retain the existing flush/date contracts. */
export function PlanToolbar({ mode, onModeChange, saveStatus, onRetry, dayStr, todayStr, onPickDay, onPrevDay, onTodayDay, onNextDay, mondayStr, onPrevWeek, onThisWeek, onNextWeek, actions }: Props) {
  // Plan dates are 0001-01-01 … 9999-12-31 (a week must fit inside): the arrow at a boundary is disabled, never a broken key.
  const step = (n: number) => mode === "day" ? validPlanDate(tryAddDaysToKey(dayStr, n)) : validWeekStart(tryAddDaysToKey(mondayStr, 7 * n));
  const canPrev = step(-1), canNext = step(1);
  const { dict, lang } = useApp(), p = dict.journal.planPresentation;
  return (
    <div className={styles.toolbar} data-testid="plan-toolbar">
      <div className={styles.modeAndStatus}>
        <Segmented name={dict.journal.tradingPlan.dayTab} value={mode} onChange={onModeChange} options={[
          { value: "day" as const, label: dict.journal.tradingPlan.dayTab, tone: "accent" },
          { value: "week" as const, label: dict.journal.tradingPlan.weekTab, tone: "accent" },
        ]} />
        <span role="status" aria-live="polite" className={saveStatus === "error" ? "text-danger text-xs" : "text-mu text-xs"} data-testid="plan-save-status">{dict.journal.planWorkspace[saveStatus]}</span>
        {saveStatus === "error" && <Button size="sm" variant="secondary" onClick={onRetry}>{dict.journal.planWorkspace.retry}</Button>}
      </div>
      <div className={styles.dateNavigation} role="group" aria-label={p.navigation}>
        <Button variant="secondary" className={styles.previous} onClick={mode === "day" ? onPrevDay : onPrevWeek} disabled={!canPrev} title={dict.journal.prevBtn} aria-label={dict.journal.prevBtn}>
          <ChevronLeft size={16} aria-hidden="true" />
        </Button>
        {mode === "day" ? (
          <div className={styles.dateField}>
            <label htmlFor="plan-date" className="sr-only">{dict.journal.planWorkspace.date}</label>
            <DateTimePicker id="plan-date" data-testid="plan-date" mode="date" showNow={false} todayDate={todayStr} value={dayStr} onChange={value => { if (value) onPickDay(value); }} />
          </div>
        ) : (
          <time dateTime={mondayStr} data-testid="plan-week-range" className={styles.weekRange}>{formatPlanRange(mondayStr, tryAddDaysToKey(mondayStr, 6) ?? mondayStr, lang)}</time>
        )}
        <Button variant="secondary" className={styles.next} onClick={mode === "day" ? onNextDay : onNextWeek} disabled={!canNext} title={dict.journal.nextBtn} aria-label={dict.journal.nextBtn}>
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
        <Button variant="secondary" className={styles.today} onClick={mode === "day" ? onTodayDay : onThisWeek}>
          {mode === "day" ? dict.journal.today : dict.journal.tradingPlan.thisWeek}
        </Button>
        {actions && <ReportDisclosure className={styles.actionsMenu} popupSide="above" popupMinWidth={360} triggerLabel={p.actions} title={p.actions} label={<MoreHorizontal size={18} aria-hidden="true" />} data-testid="plan-actions" onClickCapture={event => {
          // The confirmation dialog must restore focus to the visible trigger, not a closed menu item.
          if (event.target instanceof Element && event.target.closest("[data-plan-dialog-action]")) {
            event.currentTarget.querySelector<HTMLButtonElement>("[data-report-control]")?.focus();
          }
        }}>
          <ReportPopup className={styles.actionsPanel}>{actions}</ReportPopup>
        </ReportDisclosure>}
      </div>
    </div>
  );
}
