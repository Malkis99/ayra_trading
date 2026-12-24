"use client";

import { planShapeBroken, planValidation, validPlanDate } from "@/lib/journal/plan-validation";
import { PlanProgress } from "./PlanProgress";
import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from "react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import type { TradingPlan, WeekPlan } from "@/lib/journal/types";
import { getLocalDateString } from "@/lib/date-utils";
import { mondayOfKey, tryAddDaysToKey } from "@/lib/day-key";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { newDayPlan } from "@/lib/journal/checklist";
import { saveWithRules } from "@/lib/journal/day-plan-write";
import { shiftPlanDay } from "@/lib/journal/plan-workspace";
import { validWeekStart } from "@/lib/journal/week-plan";
import { ReliablePlanQueue, planDrafts, registerPlanEditor, type PlanDraft, type PlanWriteState as PlanSaveState } from "@/lib/journal/plan-persistence";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import styles from "./TradingPlan.module.css";
import { DailyPlanOverview } from "./DailyPlanOverview";
import { PlanBackupTools } from "./PlanBackupTools";
import { PlanToolbar } from "./trading-plan/PlanToolbar";
import { PlanWorkspaceNotices } from "./trading-plan/PlanWorkspaceNotices";
import { PlanDayActions } from "./trading-plan/PlanDayActions";
import { PlanDayLine } from "./trading-plan/PlanDayLine";
import { PlanPrepConfirm } from "./trading-plan/PlanPrepConfirm";
import { PlanBiasSection } from "./trading-plan/PlanBiasSection";
import { PlanLevelsSection } from "./trading-plan/PlanLevelsSection";
import { PlanEventsSection } from "./trading-plan/PlanEventsSection";
import { PlanLimitsSection } from "./trading-plan/PlanLimitsSection";
import { PlanChecklistSection } from "./trading-plan/PlanChecklistSection";
import { PlanNoteSection } from "./trading-plan/PlanNoteSection";
import { PlanReviewSection, updateDayReview } from "./trading-plan/PlanReviewSection";
import { WeekPlanEditor } from "./trading-plan/WeekPlanEditor";

/** The week n days away, or the same week when that would leave the supported date range (0000-01-01 … 9999-12-31). */
const shiftDay = (day: string, n: number) => { const next = tryAddDaysToKey(day, n); return validPlanDate(next) ? next : day; };
const shiftWeek = (monday: string, n: number) => { const next = tryAddDaysToKey(monday, n); return next !== null && validWeekStart(next) ? next : monday; };

const subscribeSpace = (notify: () => void) => spaceTabChannel.subscribe(() => notify());
export function TradingPlanTab() {
  const scope = useSyncExternalStore(subscribeSpace, () => AppStorage.getActiveSpaceId(), () => "guest");
  return <TradingPlanEditor key={scope} scope={scope} />;
}

function TradingPlanEditor({ scope }: { scope: string }) {
  const { dict, lang, showToast } = useApp();
  const { gameState, gameDay, checkAndClosePlanQuests, recordPlanAchievements } = useGame();
  const {
    plans,
    ready, cloudFlagKnown, cloudStatus, cloudActive, refresh,
    weekPlans,
    trades,
    strategies,
    accounts,
    getTradingPlan,
    saveTradingPlan,
    getWeekPlan,
    saveWeekPlan,
  } = useJournal();

  // Find primary prop account or first prop account with active rules
  const propAccountWithRules = useMemo(() => {
    const primary = accounts.find((a) => a.type === "prop" && !a.archivedAt && a.isPrimaryProp && a.propRules && a.propRules.startedAt);
    if (primary) return primary;
    return accounts.find((a) => a.type === "prop" && !a.archivedAt && a.propRules && a.propRules.startedAt);
  }, [accounts]);

  // Mode: 'day' | 'week'
  const [mode, setMode] = useState<"day" | "week">("day");
  // The companion's link to the week (`?view=week`); the parameter is then removed.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("view") !== "week") return;
    setMode("week");
    url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url.toString());
  }, []);

  // A link from Quests (`?focus=limits`) opens the block that closes the quest: scroll to it and focus its first field.
  // The blocks can appear a moment later (journal data loading), so a few short tries; the parameter is then removed.
  useEffect(() => {
    const focus = new URLSearchParams(window.location.search).get("focus");
    if (!focus || !/^(bias|levels|events|limits|checklist|review)$/.test(focus)) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      const el = document.getElementById(`plan-${focus}`);
      if (!el) {
        if (++tries < 20) timer = setTimeout(go, 100);
        return;
      }
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (el instanceof HTMLDetailsElement) el.open = true;
      el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
      el.querySelector<HTMLElement>("input, textarea, select, button")?.focus({ preventScroll: true });
      el.setAttribute("data-focused", "true");
      timer = setTimeout(() => el.removeAttribute("data-focused"), 2500);
      const url = new URL(window.location.href);
      url.searchParams.delete("focus");
      window.history.replaceState(window.history.state, "", url.toString());
    };
    go();
    return () => clearTimeout(timer);
  }, []);

  // Explicit calendar date in the profile timezone; not a device-local midnight.
  const [dayStr, setDayStr] = useState(() => getLocalDateString(new Date(), gameState.profile?.timezone));
  const dayChosen = useRef(false);
  const initialDayOffset = useRef(0);

  // A link from Quests to tomorrow's plan (`?day=tomorrow`, the mission «Plan for tomorrow»): open that day once
  useEffect(() => {
    const url = new URL(window.location.href);
    const date = url.searchParams.get("date");
    if (validPlanDate(date)) { dayChosen.current = true; setDayStr(date); return; }
    if (url.searchParams.get("day") !== "tomorrow") return;
    initialDayOffset.current = 1;
    setDayStr(shiftPlanDay(getLocalDateString(new Date(), gameState.profile?.timezone), 1));
    url.searchParams.delete("day");
    window.history.replaceState(window.history.state, "", url.toString());
  }, [gameState.profile?.timezone]);
  // Bookmark changed civil days after initialization; never overwrite an incoming deep link with today.
  const lastURLDay = useRef(dayStr);
  useEffect(() => {
    const changed = lastURLDay.current !== dayStr;
    lastURLDay.current = dayStr;
    if (!dayChosen.current || !changed) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("date") === dayStr) return;
    url.searchParams.set("date", dayStr);
    window.history.replaceState(window.history.state, "", url.toString());
  }, [dayStr]);
  const weekChosen = useRef(false);
  const [mondayStr, setMondayStr] = useState(() => mondayOfKey(getLocalDateString(new Date(), gameState.profile?.timezone)));
  useEffect(() => { if (!weekChosen.current) setMondayStr(mondayOfKey(getLocalDateString(new Date(), gameState.profile?.timezone))); }, [gameState.profile?.timezone]);

  // Current Day Plan state
  const [dayPlan, setDayPlan] = useState<TradingPlan>(() => {
    return getTradingPlan(dayStr) ?? newDayPlan(dayStr, undefined, plans);
  });

  // Current Week Plan state
  const [weekPlanState, setWeekPlanState] = useState<WeekPlan>(() => {
    const existing = getWeekPlan(mondayStr);
    if (existing) return existing;
    const nowIso = new Date().toISOString();
    return {
      weekStartDate: mondayStr,
      goals: [""],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });

  const [daySaveState, setDaySaveState] = useState<PlanSaveState>(() => getTradingPlan(dayStr) ? "saved" : "idle");
  const [weekSaveState, setWeekSaveState] = useState<PlanSaveState>(() => getWeekPlan(mondayStr) ? "saved" : "idle");
  const saveStatus = mode === "day" ? daySaveState : weekSaveState;
  const mounted = useRef(true);
  const plansRef = useRef(plans);
  plansRef.current = plans;
  // Existing quest/achievement conditions and call arguments are unchanged.
  const savePlanAndCheck = useCallback((plan: TradingPlan) => {
    const saved = saveWithRules(plan, { today: getLocalDateString(new Date(), gameState.profile?.timezone), dates: plansRef.current.map(p => p.date), read: getTradingPlan, save: saveTradingPlan });
    checkAndClosePlanQuests(saved, trades);
    recordPlanAchievements([saved, ...plansRef.current.filter(p => p.date !== saved.date)]);
    return saved;
  }, [saveTradingPlan, getTradingPlan, checkAndClosePlanQuests, recordPlanAchievements, trades, gameState.profile?.timezone]);
  const dayRef = useRef(dayPlan);
  const weekRef = useRef(weekPlanState);
  const writeDay = useRef(savePlanAndCheck); writeDay.current = plan => { if (!cloudFlagKnown) throw new Error("Cloud policy unknown; draft retained"); return savePlanAndCheck(plan); };
  const writeWeek = useRef(saveWeekPlan); writeWeek.current = plan => { if (!cloudFlagKnown) throw new Error("Cloud policy unknown; draft retained"); return saveWeekPlan(plan); };
  const readDay = useRef(getTradingPlan); readDay.current = getTradingPlan;
  const readWeek = useRef(getWeekPlan); readWeek.current = getWeekPlan;
  const dayQueue = useMemo(() => new ReliablePlanQueue<TradingPlan>('day', scope,
    key => readDay.current(key), plan => writeDay.current(plan), state => { if (mounted.current) setDaySaveState(state); },
    (saved, original) => { if (mounted.current && dayRef.current === original) { dayRef.current = saved; setDayPlan(saved); } }), [scope]);
  const weekQueue = useMemo(() => new ReliablePlanQueue<WeekPlan>('week', scope,
    key => readWeek.current(key), plan => writeWeek.current(plan), state => { if (mounted.current) setWeekSaveState(state); },
    (saved, original) => { if (mounted.current && weekRef.current === original) { weekRef.current = saved; setWeekPlanState(saved); } }), [scope]);
  const flushPending = useCallback(async () => {
    const daySaved = await dayQueue.flush(); const weekSaved = await weekQueue.flush(); return daySaved && weekSaved;
  }, [dayQueue, weekQueue]);
  const [recoverable, setRecoverable] = useState<PlanDraft[]>([]);
  useEffect(() => {
    let active = true;
    void planDrafts.list(scope).then(rows => { if (active && AppStorage.getActiveSpaceId() === scope) setRecoverable(rows); }).catch(() => undefined);
    return () => { active = false; };
  }, [scope]);
  useEffect(() => {
    // Profile data can arrive after hydration. Follow its today until the person edits/navigates.
    if (!dayChosen.current) setDayStr(shiftPlanDay(getLocalDateString(new Date(), gameState.profile?.timezone), initialDayOffset.current));
  }, [gameState.profile?.timezone]);
  useEffect(() => {
    // Cloud/another tab can load a plan after mount. Never replace an unconfirmed local draft.
    if (dayRef.current.date === dayStr && dayQueue.hasPending()) return;
    const existing = getTradingPlan(dayStr);
    const plan = existing || newDayPlan(dayStr, undefined, plans);
    dayQueue.observe(existing); dayRef.current = plan; setDayPlan(plan); setDaySaveState(existing ? "saved" : "idle");
  }, [dayStr, getTradingPlan, plans, dayQueue]);
  useEffect(() => {
    if (weekRef.current.weekStartDate === mondayStr && weekQueue.hasPending()) return;
    const existing = getWeekPlan(mondayStr);
    const now = new Date().toISOString();
    const plan = existing || { weekStartDate: mondayStr, goals: [""], createdAt: now, updatedAt: now };
    weekQueue.observe(existing); weekRef.current = plan; setWeekPlanState(plan); setWeekSaveState(existing ? "saved" : "idle");
  }, [mondayStr, getWeekPlan, weekPlans, weekQueue]);
  useEffect(() => {
    mounted.current = true;
    const beforeUnload = (event: BeforeUnloadEvent) => { if (dayQueue.hasPending() || weekQueue.hasPending()) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", beforeUnload);
    const unbind = spaceTabChannel.subscribe(() => { if (AppStorage.getActiveSpaceId() !== scope) { dayQueue.stop(); weekQueue.stop(); } });
    const unregister = AppStorage.registerFlushHandler(async oldScope => { if (oldScope === scope) await flushPending(); });
    const leaveEditors = registerPlanEditor(scope, flushPending);
    return () => { mounted.current = false; leaveEditors(); unregister(); if (AppStorage.getActiveSpaceId() !== scope) { dayQueue.stop(); weekQueue.stop(); } window.removeEventListener("beforeunload", beforeUnload); void flushPending().finally(unbind); };
  }, [flushPending, dayQueue, weekQueue, scope]);
  const updateDayPlan = useCallback((updater: (previous: TradingPlan) => TradingPlan) => {
    dayChosen.current = true;
    const next = { ...updater(dayRef.current), updatedAt: new Date().toISOString() };
    dayRef.current = next; setDayPlan(next); dayQueue.enqueue(next);
  }, [dayQueue]);
  const updateWeekPlan = useCallback((updater: (previous: WeekPlan) => WeekPlan) => {
    const next = { ...updater(weekRef.current), updatedAt: new Date().toISOString() };
    weekRef.current = next; setWeekPlanState(next); weekQueue.enqueue(next);
  }, [weekQueue]);

  // Day Navigation handlers
  const handlePrevDay = async () => {
    dayChosen.current = true;
    if (await flushPending()) setDayStr(previous => shiftDay(previous, -1));
  };

  const handleNextDay = async () => {
    dayChosen.current = true;
    if (await flushPending()) setDayStr(previous => shiftDay(previous, 1));
  };

  const handleTodayDay = async () => {
    dayChosen.current = true;
    if (await flushPending()) setDayStr(getLocalDateString(new Date(), gameState.profile?.timezone));
  };

  // Week Navigation handlers
  const handlePrevWeek = async () => {
    if (!await flushPending()) return;
    weekChosen.current = true; setMondayStr(previous => shiftWeek(previous, -7));
  };

  const handleNextWeek = async () => {
    if (!await flushPending()) return;
    weekChosen.current = true; setMondayStr(previous => shiftWeek(previous, 7));
  };

  const handleThisWeek = async () => {
    if (await flushPending()) { weekChosen.current = true; setMondayStr(mondayOfKey(getLocalDateString(new Date(), gameState.profile?.timezone))); }
  };

  // Copy previous day's plan
  const [copyConfirm, setCopyConfirm] = useState(false);
  const handleCopyPreviousPlan = async () => {
    // Find last existing plan before current dayStr
    const allSorted = [...plans]
      .filter((p) => p.date < dayStr)
      .sort((a, b) => b.date.localeCompare(a.date));

    const prevPlan = allSorted[0];
    if (!prevPlan) {
      showToast(dict.journal.tradingPlan.noPreviousPlanToast);
      return;
    }

    updateDayPlan((current) => {
      // Copy only the previous checklist structure; never carry completion marks.
      const copiedChecklist = (prevPlan.checklist || []).map(item => ({ ...item, done: false }));

      return {
        ...current,
        limits: prevPlan.limits ? { ...prevPlan.limits } : current.limits,
        checklist: copiedChecklist,
      };
    });

    if (await dayQueue.flush()) showToast(dict.journal.tradingPlan.planCopiedToast);
  };


  // Kept here (not in the checklist section) so an unfinished custom item survives switching between day and week.
  const [customChecklistInput, setCustomChecklistInput] = useState("");

  const handleCompleteDayReview = async () => {
    updateDayReview(updateDayPlan, (prev) => ({
      ...prev,
      completedAt: new Date().toISOString(),
    }));
    if (await dayQueue.flush()) showToast(dict.journal.tradingPlan.dayCompletedToast);
  };

  const exportDraft = () => {
    const draft = mode === 'day' ? dayQueue.draft() : weekQueue.draft(); if (!draft) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], {type:'application/json'})); const a = document.createElement('a'); a.href = url; a.download = 'ayra-plan-draft.json'; a.click(); URL.revokeObjectURL(url);
  };
  const recoverDraft = (row: PlanDraft) => {
    if (AppStorage.getActiveSpaceId() !== scope) return;
    if (row.kind === 'day') { dayRef.current = row.value as TradingPlan; setDayPlan(row.value as TradingPlan); dayQueue.recover(row as PlanDraft<TradingPlan>); }
    else { weekRef.current = row.value as WeekPlan; setWeekPlanState(row.value as WeekPlan); weekQueue.recover(row as PlanDraft<WeekPlan>); }
    setRecoverable(rows => rows.filter(item => item.id !== row.id));
  };

  // A week with a damaged start date opens read-only too: the editor needs its seven days, and saving it is refused anyway.
  const broken = planShapeBroken(mode === 'day' ? dayPlan : weekPlanState);
  if (broken) return <section className={styles.plan} data-testid="trading-plan"><p role="alert" className="text-sm text-danger">{dict.journal.planWorkspace.invalidRecord}</p><PlanBackupTools/></section>;
  return (
    <div className={styles.plan} data-testid="trading-plan">
      <ConfirmDialog isOpen={copyConfirm} title={dict.journal.planWorkspace.copyTitle} description={dict.journal.planWorkspace.copyDescription} confirmLabel={dict.journal.planWorkspace.copyAction} cancelLabel={dict.confirmDialog.cancel} onCancel={() => setCopyConfirm(false)} onConfirm={() => { setCopyConfirm(false); handleCopyPreviousPlan(); }} />
      {/* Mode Switcher & Save Status Header */}
      <fieldset disabled={!ready} className={`${styles.workspace} min-w-0 border-0 p-0`}>
      <PlanToolbar
        todayStr={getLocalDateString(new Date(), gameState.profile?.timezone)}
        mode={mode}
        onModeChange={async value => { if (await flushPending()) setMode(value); }}
        saveStatus={saveStatus}
        onRetry={flushPending}
        dayStr={dayStr}
        onPickDay={async value => { if (await flushPending()) { dayChosen.current = true; setDayStr(value); } }}
        onPrevDay={handlePrevDay}
        onTodayDay={handleTodayDay}
        onNextDay={handleNextDay}
        mondayStr={mondayStr}
        onPrevWeek={handlePrevWeek}
        onThisWeek={handleThisWeek}
        onNextWeek={handleNextWeek}
        actions={<>{mode === "day" && (
          <PlanDayActions
            onCopy={() => { if (plans.some(plan => plan.date < dayStr)) setCopyConfirm(true); else showToast(dict.journal.tradingPlan.noPreviousPlanToast); }}
            propAccount={propAccountWithRules}
            update={updateDayPlan}
          />
        )}<PlanBackupTools /></>}
      />

      <PlanWorkspaceNotices
        invalid={planValidation(mode === "day" ? dayPlan : weekPlanState).length > 0}
        saveStatus={saveStatus}
        onExportDraft={exportDraft}
        compare={{draft: mode === 'day' ? dayPlan : weekPlanState, saved: mode === 'day' ? getTradingPlan(dayStr) : getWeekPlan(mondayStr)}}
        onLoadSaved={() => { (mode === 'day' ? dayQueue : weekQueue).retainAndReload(); refresh(); void planDrafts.list(scope).then(setRecoverable).catch(() => undefined); }}
        cloudActive={cloudActive}
        cloudStatus={cloudStatus}
        recoverable={recoverable.filter(row => row.kind === mode && row.key === (mode === 'day' ? dayStr : mondayStr))}
        onRecover={recoverDraft}
      />
      {/* MODE 1: DAY PLAN */}
      {mode === "day" && (
        <div className="space-y-4">
          <PlanPrepConfirm plan={dayPlan} dayStr={dayStr} gameDay={gameDay} timezone={gameState.profile?.timezone} saved={!!getTradingPlan(dayStr)} update={updateDayPlan} />

          <PlanDayLine plan={dayPlan} strategies={strategies} />

          <DailyPlanOverview plan={getTradingPlan(dayStr) ?? dayPlan} trades={trades} timezone={gameState.profile?.timezone} dict={dict} />

          {/* Card Blocks Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PlanBiasSection plan={dayPlan} update={updateDayPlan} />
            <PlanLevelsSection plan={dayPlan} update={updateDayPlan} />
            <PlanEventsSection plan={dayPlan} update={updateDayPlan} />
            <PlanLimitsSection plan={dayPlan} update={updateDayPlan} strategies={strategies} />
            <PlanChecklistSection plan={dayPlan} update={updateDayPlan} customInput={customChecklistInput} onCustomInput={setCustomChecklistInput} />
            <PlanNoteSection plan={dayPlan} update={updateDayPlan} />
            <PlanReviewSection plan={dayPlan} update={updateDayPlan} onComplete={handleCompleteDayReview} />
          </div>
          <PlanProgress variant="plan" from={dayStr} to={dayStr}/>
        </div>
      )}

      {/* MODE 2: WEEK PLAN */}
      {mode === "week" && <WeekPlanEditor key={weekPlanState.weekStartDate} plan={weekPlanState} update={updateWeekPlan} todayStr={getLocalDateString(new Date(), gameState.profile?.timezone)} />}
      {mode === "week" && <PlanProgress variant="plan" from={mondayStr} to={shiftPlanDay(mondayStr, 6)}/>}
      </fieldset>
    </div>
  );
}
