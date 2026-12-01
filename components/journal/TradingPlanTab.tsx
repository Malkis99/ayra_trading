"use client";

import { PlanBackupTools } from "./PlanBackupTools";
import { planValidation, validPlanDate } from "@/lib/journal/plan-validation";
import { PlanProgress } from "./PlanProgress";
import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from "react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import {
  TradingPlan,
  WeekPlan,
  PlanBiasItem,
  PlanLevelItem,
  PlanEventItem,
  PlanLimits,
  PlanChecklistItem,
  DayReview,
  EMOTIONS_CATALOG,
  INSTRUMENT_AUTOCOMPLETE,
} from "@/lib/journal/types";
import { getLocalDateString } from "@/lib/date-utils";
import { dayKeyInZone, mondayOfKey } from "@/lib/day-key";
import { formatString } from "@/lib/i18n";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Copy,
  Check,
  CheckSquare,
  AlertCircle,
  HelpCircle,
  Sparkles,
  Info,
} from "lucide-react";
import { Button, Checkbox, DateTimePicker, Segmented } from "@/components/ui";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { shiftPlanDay } from "@/lib/journal/plan-workspace";
import { ReliablePlanQueue, planDrafts, type PlanDraft, type PlanWriteState as PlanSaveState } from "@/lib/journal/plan-persistence";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import styles from "./TradingPlan.module.css";
import { DailyPlanOverview } from "./DailyPlanOverview";

export const STANDARD_CHECKLIST_KEYS = [
  "bias_defined",
  "key_levels_marked",
  "events_checked",
  "risk_limits_checked",
  "ready_to_follow_plan",
] as const;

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
  const weekChosen = useRef(false);
  const [mondayStr, setMondayStr] = useState(() => mondayOfKey(getLocalDateString(new Date(), gameState.profile?.timezone)));
  useEffect(() => { if (!weekChosen.current) setMondayStr(mondayOfKey(getLocalDateString(new Date(), gameState.profile?.timezone))); }, [gameState.profile?.timezone]);

  // Current Day Plan state
  const [dayPlan, setDayPlan] = useState<TradingPlan>(() => {
    const existing = getTradingPlan(dayStr);
    if (existing) return existing;
    const nowIso = new Date().toISOString();
    return {
      date: dayStr,
      bias: [],
      levels: [],
      events: [],
      checklist: STANDARD_CHECKLIST_KEYS.map((key) => ({ key, done: false })),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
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
    const saved = saveTradingPlan(plan);
    checkAndClosePlanQuests(saved, trades);
    recordPlanAchievements([saved, ...plansRef.current.filter(p => p.date !== saved.date)]);
    return saved;
  }, [saveTradingPlan, checkAndClosePlanQuests, recordPlanAchievements, trades]);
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
    const now = new Date().toISOString();
    const plan = existing || { date: dayStr, bias: [], levels: [], events: [], checklist: STANDARD_CHECKLIST_KEYS.map(key => ({ key, done: false })), createdAt: now, updatedAt: now };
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
    return () => { mounted.current = false; unregister(); if (AppStorage.getActiveSpaceId() !== scope) { dayQueue.stop(); weekQueue.stop(); } window.removeEventListener("beforeunload", beforeUnload); void flushPending().finally(unbind); };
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
    if (await flushPending()) setDayStr(previous => shiftPlanDay(previous, -1));
  };

  const handleNextDay = async () => {
    dayChosen.current = true;
    if (await flushPending()) setDayStr(previous => shiftPlanDay(previous, 1));
  };

  const handleTodayDay = async () => {
    dayChosen.current = true;
    if (await flushPending()) setDayStr(getLocalDateString(new Date(), gameState.profile?.timezone));
  };

  // Week Navigation handlers
  const handlePrevWeek = async () => {
    if (!await flushPending()) return;
    weekChosen.current = true; setMondayStr(previous => shiftPlanDay(previous, -7));
  };

  const handleNextWeek = async () => {
    if (!await flushPending()) return;
    weekChosen.current = true; setMondayStr(previous => shiftPlanDay(previous, 7));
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

  // Active strategy default risk tooltip
  const activeStrategyWithLimit = useMemo(() => {
    return strategies.find((s) => !s.archivedAt && s.riskLimit?.value != null);
  }, [strategies]);

  // Handlers for Bias
  const handleAddBias = () => {
    if (dayPlan.bias.length >= 8) return;
    updateDayPlan((prev) => ({
      ...prev,
      // an empty row: the person chooses the instrument and the direction (owner decision for QH-6.3)
      bias: [...prev.bias, { instrument: "", note: "" }],
    }));
  };

  const handleUpdateBias = (index: number, field: keyof PlanBiasItem, value: any) => {
    updateDayPlan((prev) => {
      const nextBias = [...prev.bias];
      nextBias[index] = { ...nextBias[index], [field]: value };
      return { ...prev, bias: nextBias };
    });
  };

  const handleDeleteBias = (index: number) => {
    updateDayPlan((prev) => ({
      ...prev,
      bias: prev.bias.filter((_, i) => i !== index),
    }));
  };

  // Handlers for Levels
  const handleAddLevel = () => {
    if (dayPlan.levels.length >= 12) return;
    updateDayPlan((prev) => ({
      ...prev,
      levels: [...prev.levels, { instrument: "", price: undefined, label: "" }],
    }));
  };

  const handleUpdateLevel = (index: number, field: keyof PlanLevelItem, value: any) => {
    updateDayPlan((prev) => {
      const nextLevels = [...prev.levels];
      nextLevels[index] = { ...nextLevels[index], [field]: value };
      return { ...prev, levels: nextLevels };
    });
  };

  const handleDeleteLevel = (index: number) => {
    updateDayPlan((prev) => ({
      ...prev,
      levels: prev.levels.filter((_, i) => i !== index),
    }));
  };

  // Handlers for Events
  const handleAddEvent = () => {
    if (dayPlan.events.length >= 8) return;
    updateDayPlan((prev) => ({
      ...prev,
      events: [...prev.events, { time: "", text: "" }],
    }));
  };

  const handleUpdateEvent = (index: number, field: keyof PlanEventItem, value: any) => {
    updateDayPlan((prev) => {
      const nextEvents = [...prev.events];
      nextEvents[index] = { ...nextEvents[index], [field]: value };
      return { ...prev, events: nextEvents };
    });
  };

  const handleDeleteEvent = (index: number) => {
    updateDayPlan((prev) => ({
      ...prev,
      events: prev.events.filter((_, i) => i !== index),
    }));
  };

  // Handlers for Limits
  const handleUpdateLimits = (limitsUpdater: (prevLimits: PlanLimits) => PlanLimits) => {
    updateDayPlan((prev) => ({
      ...prev,
      limits: limitsUpdater(prev.limits || {}),
    }));
  };

  // Handlers for Checklist
  const handleToggleChecklist = (index: number) => {
    updateDayPlan((prev) => {
      const nextList = [...prev.checklist];
      nextList[index] = { ...nextList[index], done: !nextList[index].done };
      return { ...prev, checklist: nextList };
    });
  };

  const [customChecklistInput, setCustomChecklistInput] = useState("");
  const handleAddCustomChecklistItem = () => {
    const trimmed = customChecklistInput.trim();
    if (!trimmed) return;
    updateDayPlan((prev) => ({
      ...prev,
      checklist: [...prev.checklist, { id: crypto.randomUUID(), text: trimmed.slice(0, 80), done: false }],
    }));
    setCustomChecklistInput("");
  };

  const handleDeleteChecklistItem = (index: number) => {
    updateDayPlan((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((_, i) => i !== index),
    }));
  };

  // Day Review handlers
  const reviewState = dayPlan.review || {
    rating: 0,
    followedPlan: "yes",
    emotions: [],
    whatWorked: "",
    whatToImprove: "",
    lesson: "",
  };

  const handleUpdateReview = (updater: (prevReview: DayReview) => DayReview) => {
    updateDayPlan((prev) => {
      const currentRev = prev.review || {
        rating: 0,
        followedPlan: "yes",
        emotions: [],
        whatWorked: "",
        whatToImprove: "",
        lesson: "",
      };
      return {
        ...prev,
        review: updater(currentRev),
      };
    });
  };

  const handleCompleteDayReview = async () => {
    handleUpdateReview((prev) => ({
      ...prev,
      completedAt: new Date().toISOString(),
    }));
    if (await dayQueue.flush()) showToast(dict.journal.tradingPlan.dayCompletedToast);
  };

  // Week Goals handlers
  const handleAddWeekGoal = () => {
    if (weekPlanState.goals.length >= 3) return;
    updateWeekPlan((prev) => ({
      ...prev,
      goals: [...prev.goals, ""],
    }));
  };

  const handleUpdateWeekGoal = (index: number, val: string) => {
    updateWeekPlan((prev) => {
      const nextGoals = [...prev.goals];
      nextGoals[index] = val.slice(0, 120);
      return { ...prev, goals: nextGoals };
    });
  };

  const handleDeleteWeekGoal = (index: number) => {
    updateWeekPlan((prev) => ({
      ...prev,
      goals: prev.goals.filter((_, i) => i !== index),
    }));
  };

  const broken = planValidation(mode === 'day' ? dayPlan : weekPlanState).some(code => ['structure','bias','levels','events','checklist','review','goals'].includes(code));
  if (broken) return <section className={styles.plan} data-testid="trading-plan"><p role="alert" className="text-sm text-danger">{dict.journal.planWorkspace.invalidRecord}</p><PlanBackupTools/></section>;
  return (
    <div className={styles.plan} data-testid="trading-plan">
      <ConfirmDialog isOpen={copyConfirm} title={dict.journal.planWorkspace.copyTitle} description={dict.journal.planWorkspace.copyDescription} confirmLabel={dict.journal.planWorkspace.copyAction} cancelLabel={dict.confirmDialog.cancel} onCancel={() => setCopyConfirm(false)} onConfirm={() => { setCopyConfirm(false); handleCopyPreviousPlan(); }} />
      {/* Mode Switcher & Save Status Header */}
      <fieldset disabled={!ready} className={`${styles.workspace} min-w-0 border-0 p-0`}>
      <div className={styles.toolbar}>
        <div className="flex items-center gap-2">
          <Segmented name={dict.journal.tradingPlan.dayTab} value={mode} onChange={async value => { if (await flushPending()) setMode(value); }} options={[
            { value: "day" as const, label: dict.journal.tradingPlan.dayTab, tone: "accent" },
            { value: "week" as const, label: dict.journal.tradingPlan.weekTab, tone: "accent" },
          ]} />
          <span role="status" aria-live="polite" className={saveStatus === "error" ? "text-danger text-xs" : "text-mu text-xs"} data-testid="plan-save-status">{dict.journal.planWorkspace[saveStatus]}</span>
          {saveStatus === "error" && <Button size="sm" variant="secondary" onClick={flushPending}>{dict.journal.planWorkspace.retry}</Button>}
        </div>

        {/* Date Selector */}
        {mode === "day" ? (
          <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
            <button
              onClick={handlePrevDay}
              className="btn-ghost p-1.5 text-mu hover:text-tx"
              title={dict.journal.prevBtn}
              aria-label={dict.journal.prevBtn}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={handleTodayDay}
              className="btn-secondary py-1 px-2.5 text-xs font-semibold"
            >
              {dict.journal.today}
            </button>
            <DateTimePicker
              mode="date"
              showNow={false}
              value={dayStr}
              onChange={async value => { if (value && await flushPending()) { dayChosen.current = true; setDayStr(value); } }}
              className="min-w-0 flex-1 sm:w-48"
              label={dict.journal.planWorkspace.date}
            />
            <button
              onClick={handleNextDay}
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
              onClick={handlePrevWeek}
              className="btn-ghost p-1.5 text-mu hover:text-tx"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={handleThisWeek}
              className="btn-secondary py-1 px-2.5 text-xs font-semibold"
            >
              {dict.journal.tradingPlan.thisWeek}
            </button>
            <span className="text-xs font-bold text-tx px-2">
              {mondayStr}
            </span>
            <button
              aria-label={dict.journal.nextBtn}
              onClick={handleNextWeek}
              className="btn-ghost p-1.5 text-mu hover:text-tx"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      {planValidation(mode === "day" ? dayPlan : weekPlanState).length > 0 && <p role="alert" className="text-xs text-danger">{dict.journal.planWorkspace.invalidLimits}</p>}
      <PlanBackupTools/>
      {saveStatus === 'error' && <Button size="sm" onClick={() => {
        const draft = mode === 'day' ? dayQueue.draft() : weekQueue.draft(); if (!draft) return;
        const url = URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'})); const a = document.createElement('a'); a.href=url; a.download='ayra-plan-draft.json'; a.click(); URL.revokeObjectURL(url);
      }}>{dict.journal.planWorkspace.exportDraft}</Button>}
      {saveStatus === 'conflict' && <div className="space-y-2">
        <p role="alert" className="text-sm text-danger">{dict.journal.planWorkspace.conflict}</p>
        <details><summary>{dict.journal.planWorkspace.compare}</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify({draft: mode === 'day' ? dayPlan : weekPlanState, saved: mode === 'day' ? getTradingPlan(dayStr) : getWeekPlan(mondayStr)}, null, 2)}</pre></details>
        <Button size="sm" onClick={() => { const draft = mode === 'day' ? dayQueue.draft() : weekQueue.draft(); if (!draft) return;
          const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], {type:'application/json'})); const a = document.createElement('a'); a.href = url; a.download = 'ayra-plan-draft.json'; a.click(); URL.revokeObjectURL(url);
        }}>{dict.journal.planWorkspace.exportDraft}</Button>
        <Button size="sm" onClick={() => { (mode === 'day' ? dayQueue : weekQueue).retainAndReload(); refresh(); void planDrafts.list(scope).then(setRecoverable).catch(() => undefined); }}>{dict.journal.planWorkspace.loadSaved}</Button>
      </div>}
      {cloudActive && <p role="status" className="text-xs text-mu">{dict.journal.planWorkspace[cloudStatus.conflicts ? 'cloudConflict' : cloudStatus.state === 'error' || cloudStatus.blocked > 0 ? 'cloudFailed' : cloudStatus.state === 'synced' && !cloudStatus.pending && !cloudStatus.blocked ? 'cloudSynced' : 'cloudPending']}</p>}
      {recoverable.filter(row => row.kind === mode && row.key === (mode === 'day' ? dayStr : mondayStr)).map(row => <div key={row.id} className="flex flex-wrap gap-2 text-xs">
        <Button size="sm" onClick={() => {
          if (AppStorage.getActiveSpaceId() !== scope) return;
          if (row.kind === 'day') { dayRef.current = row.value as TradingPlan; setDayPlan(row.value as TradingPlan); dayQueue.recover(row as PlanDraft<TradingPlan>); }
          else { weekRef.current = row.value as WeekPlan; setWeekPlanState(row.value as WeekPlan); weekQueue.recover(row as PlanDraft<WeekPlan>); }
          setRecoverable(rows => rows.filter(item => item.id !== row.id));
        }}>{dict.journal.planWorkspace.recover} · {row.key}</Button>
      </div>)}
      {/* MODE 1: DAY PLAN */}
      {mode === "day" && (
        <div className="space-y-4">
          {/* Copy Previous Plan Button & Prop Limits Suggestion */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              onClick={() => { if (plans.some(plan => plan.date < dayStr)) setCopyConfirm(true); else showToast(dict.journal.tradingPlan.noPreviousPlanToast); }}
              className="btn-ghost text-xs py-1.5 px-3 flex items-center gap-1.5 text-acc hover:text-tx border border-line rounded-xl"
            >
              <Copy size={14} />
              <span>{dict.journal.tradingPlan.copyPrevPlanBtn}</span>
            </button>

            {propAccountWithRules && propAccountWithRules.propRules && (
              <button
                type="button"
                onClick={() => {
                  const r = propAccountWithRules.propRules!;
                  let maxDailyLossLimit: { type: "r" | "percent"; value: number } | undefined = undefined;
                  if (r.maxDailyLoss) {
                    const initBal = r.initialBalance ?? propAccountWithRules.startBalance ?? 0;
                    if (r.maxDailyLoss.type === "percent") {
                      maxDailyLossLimit = { type: "percent", value: r.maxDailyLoss.value };
                    } else if (initBal > 0) {
                      const pct = Number(((r.maxDailyLoss.value / initBal) * 100).toFixed(2));
                      maxDailyLossLimit = { type: "percent", value: pct };
                    }
                  }
                  updateDayPlan((prev) => ({
                    ...prev,
                    limits: {
                      ...prev.limits,
                      maxDailyLoss: maxDailyLossLimit || prev.limits?.maxDailyLoss,
                    },
                  }));
                  showToast(dict.journal.propRules.applyLimitsBtn);
                }}
                className="btn-ghost text-xs py-1.5 px-3 flex items-center gap-1.5 text-vi hover:text-tx border border-vi/30 bg-vi/10 rounded-xl font-medium"
              >
                <Sparkles size={14} />
                <span>{dict.journal.propRules.applyLimitsBtn}</span>
              </button>
            )}
          </div>

          {/* A plan made on an earlier day counts for today's «Preparation» only after today's confirmation (В16) */}
          {(() => {
            const tz = gameState.profile?.timezone;
            const dayOf = (iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? dayKeyInZone(new Date(iso), tz) : null);
            const made = dayOf(dayPlan.firstSavedAt || dayPlan.createdAt);
            const inAdvance = dayStr === gameDay && !!getTradingPlan(dayStr) && !!made && made < gameDay;
            if (!inAdvance) return null;
            const confirmed = dayOf(dayPlan.prepConfirmedAt) === gameDay;
            const tp = dict.journal.tradingPlan;
            const time = confirmed
              ? new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { hour: "2-digit", minute: "2-digit", timeZone: tz || undefined }).format(new Date(dayPlan.prepConfirmedAt!))
              : "";
            return (
              <div className="card p-4 border border-vi/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="prep-confirm">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-tx">{tp.prepConfirmTitle}</h4>
                  <p className="text-xs text-mu mt-0.5">{tp.prepConfirmText}</p>
                </div>
                {confirmed ? (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-success shrink-0" data-testid="prep-confirmed">
                    <Check size={14} aria-hidden="true" />
                    {formatString(tp.prepConfirmedAt, { time })}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateDayPlan((prev) => ({ ...prev, prepConfirmedAt: new Date().toISOString() }))}
                    className="btn-primary text-xs py-2 px-3 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
                    data-testid="prep-confirm-btn"
                  >
                    {tp.prepConfirmBtn}
                  </button>
                )}
              </div>
            );
          })()}

          <PlanProgress variant="plan" from={dayStr} to={dayStr}/>
          <DailyPlanOverview plan={getTradingPlan(dayStr) ?? dayPlan} trades={trades} timezone={gameState.profile?.timezone} dict={dict} />

          {/* Card Blocks Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* BLOCK 1: BIAS */}
            <div id="plan-bias" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-vi" />
                  <h4 className="font-bold text-sm text-tx">
                    {dict.journal.tradingPlan.biasTitle}
                  </h4>
                  <span className="text-[10px] text-mu font-semibold">
                    ({dayPlan.bias.length}/8)
                  </span>
                </div>
                {dayPlan.bias.length < 8 && (
                  <button
                    onClick={handleAddBias}
                    className="btn-ghost text-xs py-1 px-2.5 flex items-center gap-1 font-medium"
                  >
                    <Plus size={13} />
                    <span>{dict.journal.addBtn}</span>
                  </button>
                )}
              </div>

              {dayPlan.bias.length === 0 ? (
                <p className="text-xs text-mu py-3 text-center italic">
                  {dict.journal.tradingPlan.noBiasHint}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {dayPlan.bias.map((bItem, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-s2/60 border border-line rounded-xl space-y-2 text-xs"
                    >
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                        <input
                          type="text"
                          value={bItem.instrument}
                          onChange={(e) =>
                            handleUpdateBias(idx, "instrument", e.target.value.toUpperCase())
                          }
                          placeholder="EURUSD, BTCUSD..."
                          className="input text-xs uppercase font-bold w-full sm:w-32"
                          list="bias-inst-list"
                        />
                        <datalist id="bias-inst-list">
                          {INSTRUMENT_AUTOCOMPLETE.map((inst) => (
                            <option key={inst} value={inst} />
                          ))}
                        </datalist>

                        <div className="flex rounded-lg border border-line bg-s1 p-0.5 text-[11px] font-semibold w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={() => handleUpdateBias(idx, "direction", "bullish")}
                            className={`flex-1 sm:flex-none px-2.5 py-1 rounded transition-colors ${
                              bItem.direction === "bullish"
                                ? "bg-emerald-500/20 text-emerald-400 font-bold"
                                : "text-mu hover:text-tx"
                            }`}
                          >
                            {dict.journal.overview.bias.bullish}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateBias(idx, "direction", "bearish")}
                            className={`flex-1 sm:flex-none px-2.5 py-1 rounded transition-colors ${
                              bItem.direction === "bearish"
                                ? "bg-rose-500/20 text-rose-400 font-bold"
                                : "text-mu hover:text-tx"
                            }`}
                          >
                            {dict.journal.overview.bias.bearish}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateBias(idx, "direction", "neutral")}
                            className={`flex-1 sm:flex-none px-2.5 py-1 rounded transition-colors ${
                              bItem.direction === "neutral"
                                ? "bg-amber-500/20 text-amber-300 font-bold"
                                : "text-mu hover:text-tx"
                            }`}
                          >
                            {dict.journal.overview.bias.neutral}
                          </button>
                        </div>
                        {!bItem.direction && (
                          <span className="text-[11px] text-mu" data-testid="bias-direction-empty">
                            {dict.journal.tradingPlan.directionNotChosen}
                          </span>
                        )}

                        <button
                          onClick={() => handleDeleteBias(idx)}
                          className="text-mu hover:text-rose-400 p-1 self-end sm:self-auto"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={bItem.note || ""}
                        onChange={(e) => handleUpdateBias(idx, "note", e.target.value.slice(0, 200))}
                        placeholder={dict.journal.tradingPlan.biasNotePlaceholder}
                        className="input text-xs w-full text-mu"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BLOCK 2: LEVELS */}
            <div id="plan-levels" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-sm text-tx">
                    {dict.journal.tradingPlan.levelsTitle}
                  </h4>
                  <span className="text-[10px] text-mu font-semibold">
                    ({dayPlan.levels.length}/12)
                  </span>
                </div>
                {dayPlan.levels.length < 12 && (
                  <button
                    onClick={handleAddLevel}
                    className="btn-ghost text-xs py-1 px-2.5 flex items-center gap-1 font-medium"
                  >
                    <Plus size={13} />
                    <span>{dict.journal.addBtn}</span>
                  </button>
                )}
              </div>

              {dayPlan.levels.length === 0 ? (
                <p className="text-xs text-mu py-3 text-center italic">
                  {dict.journal.tradingPlan.noLevelsHint}
                </p>
              ) : (
                <div className="space-y-2">
                  {dayPlan.levels.map((lvl, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs">
                      <input
                        type="text"
                        value={lvl.instrument || ""}
                        onChange={(e) => handleUpdateLevel(idx, "instrument", e.target.value.toUpperCase())}
                        placeholder={dict.journal.tradingPlan.instrumentPlaceholder}
                        className="input text-xs uppercase font-bold w-24 flex-none"
                      />
                      <input
                        type="number"
                        step="any"
                        value={lvl.price != null ? lvl.price : ""}
                        onChange={(e) =>
                          handleUpdateLevel(
                            idx,
                            "price",
                            e.target.value ? parseFloat(e.target.value) : undefined
                          )
                        }
                        placeholder={dict.journal.tradingPlan.pricePlaceholder}
                        className="input text-xs w-28 flex-none"
                      />
                      <input
                        type="text"
                        value={lvl.label || ""}
                        onChange={(e) => handleUpdateLevel(idx, "label", e.target.value.slice(0, 80))}
                        placeholder={dict.journal.tradingPlan.labelPlaceholder}
                        className="input text-xs flex-1"
                      />
                      <button
                        onClick={() => handleDeleteLevel(idx)}
                        className="text-mu hover:text-rose-400 p-1"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BLOCK 3: EVENTS */}
            <div id="plan-events" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-sm text-tx">
                    {dict.journal.tradingPlan.eventsTitle}
                  </h4>
                  <span className="text-[10px] text-mu font-semibold">
                    ({dayPlan.events.length}/8)
                  </span>
                </div>
                {dayPlan.events.length < 8 && (
                  <button
                    onClick={handleAddEvent}
                    className="btn-ghost text-xs py-1 px-2.5 flex items-center gap-1 font-medium"
                  >
                    <Plus size={13} />
                    <span>{dict.journal.addBtn}</span>
                  </button>
                )}
              </div>

              {dayPlan.events.length === 0 ? (
                <p className="text-xs text-mu py-3 text-center italic">
                  {dict.journal.tradingPlan.noEventsHint}
                </p>
              ) : (
                <div className="space-y-2">
                  {dayPlan.events.map((evt, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs">
                      <input
                        type="text"
                        value={evt.time || ""}
                        onChange={(e) => handleUpdateEvent(idx, "time", e.target.value)}
                        placeholder="15:30"
                        className="input text-xs w-20 flex-none"
                      />
                      <input
                        type="text"
                        value={evt.text || ""}
                        onChange={(e) => handleUpdateEvent(idx, "text", e.target.value.slice(0, 120))}
                        placeholder={dict.journal.tradingPlan.eventTextPlaceholder}
                        className="input text-xs flex-1"
                      />
                      <button
                        onClick={() => handleDeleteEvent(idx)}
                        className="text-mu hover:text-rose-400 p-1"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BLOCK 4: LIMITS */}
            <div id="plan-limits" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-4 space-y-3 border border-line">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <h4 className="font-bold text-sm text-tx">
                  {dict.journal.tradingPlan.limitsTitle}
                </h4>

                {/* Strategy Tooltip hint */}
                {activeStrategyWithLimit && (
                  <div
                    className="text-[10px] text-acc flex items-center gap-1 bg-s2/80 px-2 py-0.5 rounded border border-line"
                    title={dict.journal.tradingPlan.fromStrategy.replace(
                      "{val}",
                      `${activeStrategyWithLimit.riskLimit?.value}${activeStrategyWithLimit.riskLimit?.type}`
                    )}
                  >
                    <Info size={11} />
                    <span>
                      {dict.journal.tradingPlan.fromStrategy.replace(
                        "{val}",
                        `${activeStrategyWithLimit.riskLimit?.value}${activeStrategyWithLimit.riskLimit?.type.toUpperCase()}`
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {/* Max Risk per Trade */}
                <div>
                  <label className="text-mu block text-[11px] mb-1">
                    {dict.journal.tradingPlan.maxRiskPerTrade}
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      aria-label={dict.journal.tradingPlan.maxRiskPerTrade}
                      step="any"
                      value={
                        dayPlan.limits?.maxRiskPerTrade?.value != null
                          ? dayPlan.limits.maxRiskPerTrade.value
                          : ""
                      }
                      onChange={(e) => {
                        const val = e.target.value ? parseFloat(e.target.value) : undefined;
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxRiskPerTrade: val != null
                            ? { type: prev.maxRiskPerTrade?.type || "r", value: val }
                            : undefined,
                        }));
                      }}
                      placeholder="1"
                      className="input text-xs w-full"
                    />
                    <Segmented<"r" | "percent">
                      name={dict.journal.tradingPlan.maxRiskPerTrade}
                      value={dayPlan.limits?.maxRiskPerTrade?.type || "r"}
                      onChange={(t) => {
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxRiskPerTrade: prev.maxRiskPerTrade
                            ? { ...prev.maxRiskPerTrade, type: t }
                            : undefined,
                        }));
                      }}
                      className="w-28 flex-none"
                      options={[
                        { value: "r", label: "R", tone: "neutral" },
                        { value: "percent", label: "%", tone: "neutral" },
                      ]}
                    />
                  </div>
                </div>

                {/* Max Daily Loss */}
                <div>
                  <label className="text-mu block text-[11px] mb-1">
                    {dict.journal.tradingPlan.maxDailyLoss}
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      aria-label={dict.journal.tradingPlan.maxDailyLoss}
                      step="any"
                      value={
                        dayPlan.limits?.maxDailyLoss?.value != null
                          ? dayPlan.limits.maxDailyLoss.value
                          : ""
                      }
                      onChange={(e) => {
                        const val = e.target.value ? parseFloat(e.target.value) : undefined;
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxDailyLoss: val != null
                            ? { type: prev.maxDailyLoss?.type || "r", value: val }
                            : undefined,
                        }));
                      }}
                      placeholder="2"
                      className="input text-xs w-full"
                    />
                    <Segmented<"r" | "percent">
                      name={dict.journal.tradingPlan.maxDailyLoss}
                      value={dayPlan.limits?.maxDailyLoss?.type || "r"}
                      onChange={(t) => {
                        handleUpdateLimits((prev) => ({
                          ...prev,
                          maxDailyLoss: prev.maxDailyLoss
                            ? { ...prev.maxDailyLoss, type: t }
                            : undefined,
                        }));
                      }}
                      className="w-28 flex-none"
                      options={[
                        { value: "r", label: "R", tone: "neutral" },
                        { value: "percent", label: "%", tone: "neutral" },
                      ]}
                    />
                  </div>
                </div>

                {/* Max Trades */}
                <div>
                  <label className="text-mu block text-[11px] mb-1">
                    {dict.journal.tradingPlan.maxTrades}
                  </label>
                  <input
                    type="number"
                    aria-label={dict.journal.tradingPlan.maxTrades}
                    value={dayPlan.limits?.maxTrades != null ? dayPlan.limits.maxTrades : ""}
                    onChange={(e) => {
                      const val = e.target.value ? Number(e.target.value) : undefined;
                      handleUpdateLimits((prev) => ({
                        ...prev,
                        maxTrades: val,
                      }));
                    }}
                    placeholder="3"
                    className="input text-xs w-full"
                  />
                </div>
              </div>
            </div>

            {/* BLOCK 5: CHECKLIST */}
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
                {dayPlan.checklist.map((item, idx) => {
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
                      <Checkbox label={label} checked={item.done} onChange={() => handleToggleChecklist(idx)} className="flex-1" />

                      {!item.key && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteChecklistItem(idx);
                          }}
                          className="text-mu hover:text-rose-400 p-1"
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
                  value={customChecklistInput}
                  onChange={(e) => setCustomChecklistInput(e.target.value)}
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

            {/* BLOCK 6: NOTE */}
            <div className="card p-4 space-y-3 border border-line lg:col-span-2">
              <h4 className="font-bold text-sm text-tx">
                {dict.journal.tradingPlan.noteTitle}
              </h4>
              <textarea
                value={dayPlan.note || ""}
                onChange={(e) =>
                  updateDayPlan((prev) => ({ ...prev, note: e.target.value.slice(0, 500) }))
                }
                maxLength={500}
                rows={3}
                placeholder={dict.journal.tradingPlan.notePlaceholder}
                className="input text-xs w-full"
              />
            </div>

            {/* BLOCK 7: DAY REVIEW (SECTION 4) */}
            <details id="plan-review" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-5 space-y-4 border border-line lg:col-span-2 bg-s2/40">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
                <div className="flex items-center gap-2">
                  <h4 className="font-serif font-bold text-base text-tx">
                    {dict.journal.tradingPlan.reviewTitle}
                  </h4>
                  {dayPlan.review?.completedAt && (
                    <span className="badge-free text-[10px] bg-emerald-500/20 text-emerald-400 border-emerald-500/30">
                      ✓ {dict.journal.tradingPlan.completedBadge}
                    </span>
                  )}
                </div>
                <ChevronRight size={15} aria-hidden="true" />
              </summary>

              {/* Day Rating 1-5 */}
              <div className="space-y-1">
                <label className="text-xs text-mu block font-semibold">
                  {dict.journal.tradingPlan.dayRatingLabel} (1–5)
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() =>
                        handleUpdateReview((prev) => ({ ...prev, rating: star }))
                      }
                      className={`w-9 h-9 rounded-xl border text-sm font-bold transition-colors ${
                        reviewState.rating >= star
                          ? "bg-amber-500/20 border-amber-500 text-amber-400"
                          : "bg-s1 border-line text-mu hover:text-tx"
                      }`}
                    >
                      {star}★
                    </button>
                  ))}
                </div>
              </div>

              {!reviewState.followedPlanConfirmedAt && <p className="text-xs text-mu">{dict.journal.planIdentity.reviewUnanswered}</p>}
              {/* Followed Plan? */}
              <div className="space-y-1">
                <label className="text-xs text-mu block font-semibold">
                  {dict.journal.tradingPlan.followedPlanLabel}
                </label>
                <div className="flex rounded-xl bg-s1 border border-line p-1 max-w-sm text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateReview((prev) => ({ ...prev, followedPlan: "yes", followedPlanConfirmedAt: new Date().toISOString() }))
                    }
                    className={`flex-1 py-1.5 px-3 rounded-lg transition-colors ${
                      reviewState.followedPlanConfirmedAt && reviewState.followedPlan === "yes"
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-bold"
                        : "text-mu hover:text-tx"
                    }`}
                  >
                    {dict.journal.tradingPlan.followedYes}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateReview((prev) => ({ ...prev, followedPlan: "partly", followedPlanConfirmedAt: new Date().toISOString() }))
                    }
                    className={`flex-1 py-1.5 px-3 rounded-lg transition-colors ${
                      reviewState.followedPlan === "partly"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold"
                        : "text-mu hover:text-tx"
                    }`}
                  >
                    {dict.journal.tradingPlan.followedPartly}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateReview((prev) => ({ ...prev, followedPlan: "no", followedPlanConfirmedAt: new Date().toISOString() }))
                    }
                    className={`flex-1 py-1.5 px-3 rounded-lg transition-colors ${
                      reviewState.followedPlan === "no"
                        ? "bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold"
                        : "text-mu hover:text-tx"
                    }`}
                  >
                    {dict.journal.tradingPlan.followedNo}
                  </button>
                </div>
              </div>

              {/* Day Emotions Multi-select */}
              <div className="space-y-1">
                <label className="text-xs text-mu block font-semibold">
                  {dict.journal.emotionsHeader}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EMOTIONS_CATALOG.map((emo) => {
                    const active = (reviewState.emotions || []).includes(emo);
                    return (
                      <button
                        key={emo}
                        type="button"
                        onClick={() =>
                          handleUpdateReview((prev) => {
                            const curEmos = prev.emotions || [];
                            const nextEmos = curEmos.includes(emo)
                              ? curEmos.filter((e) => e !== emo)
                              : [...curEmos, emo];
                            return { ...prev, emotions: nextEmos };
                          })
                        }
                        className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                          active
                            ? "bg-acc/20 border-acc text-tx font-bold"
                            : "bg-s1 border-line text-mu hover:text-tx"
                        }`}
                      >
                        {dict.journal.emotions[emo]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Three Text Areas: What worked, What to improve, Lesson */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-mu block font-semibold mb-1">
                    {dict.journal.tradingPlan.whatWorkedLabel}
                  </label>
                  <textarea
                    value={reviewState.whatWorked || ""}
                    onChange={(e) =>
                      handleUpdateReview((prev) => ({
                        ...prev,
                        whatWorked: e.target.value.slice(0, 300),
                      }))
                    }
                    maxLength={300}
                    rows={3}
                    placeholder={dict.journal.tradingPlan.whatWorkedPlaceholder}
                    className="input text-xs w-full"
                  />
                </div>

                <div>
                  <label className="text-xs text-mu block font-semibold mb-1">
                    {dict.journal.tradingPlan.whatToImproveLabel}
                  </label>
                  <textarea
                    value={reviewState.whatToImprove || ""}
                    onChange={(e) =>
                      handleUpdateReview((prev) => ({
                        ...prev,
                        whatToImprove: e.target.value.slice(0, 300),
                      }))
                    }
                    maxLength={300}
                    rows={3}
                    placeholder={dict.journal.tradingPlan.whatToImprovePlaceholder}
                    className="input text-xs w-full"
                  />
                </div>

                <div>
                  <label className="text-xs text-mu block font-semibold mb-1">
                    {dict.journal.tradingPlan.lessonLabel}
                  </label>
                  <textarea
                    value={reviewState.lesson || ""}
                    onChange={(e) =>
                      handleUpdateReview((prev) => ({
                        ...prev,
                        lesson: e.target.value.slice(0, 300),
                      }))
                    }
                    maxLength={300}
                    rows={3}
                    placeholder={dict.journal.tradingPlan.lessonPlaceholder}
                    className="input text-xs w-full"
                  />
                </div>
              </div>

              {/* Complete Day Button */}
              <div className="flex justify-end pt-2">
                <button
                  onClick={handleCompleteDayReview}
                  className="btn-primary py-2 px-5 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Check size={15} />
                  <span>{dict.journal.tradingPlan.completeDayBtn}</span>
                </button>
              </div>
            </details>
          </div>
        </div>
      )}

      {mode === "week" && <PlanProgress variant="plan" from={mondayStr} to={shiftPlanDay(mondayStr, 6)}/>}
      {/* MODE 2: WEEK PLAN */}
      {mode === "week" && (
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
              {weekPlanState.goals.length < 3 && (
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
              {weekPlanState.goals.map((goal, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-xs font-bold text-mu w-5">{idx + 1}.</span>
                  <input
                    type="text"
                    value={goal}
                    onChange={(e) => handleUpdateWeekGoal(idx, e.target.value)}
                    placeholder={dict.journal.tradingPlan.weekGoalPlaceholder}
                    className="input text-xs flex-1"
                  />
                  {weekPlanState.goals.length > 1 && (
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
              value={weekPlanState.focus || ""}
              onChange={(e) =>
                updateWeekPlan((prev) => ({ ...prev, focus: e.target.value.slice(0, 200) }))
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
              value={weekPlanState.summary || ""}
              onChange={(e) =>
                updateWeekPlan((prev) => ({ ...prev, summary: e.target.value.slice(0, 500) }))
              }
              maxLength={500}
              rows={4}
              placeholder={dict.journal.tradingPlan.weekSummaryPlaceholder}
              className="input text-xs w-full"
            />
          </div>
        </div>
      )}
      </fieldset>
    </div>
  );
}
