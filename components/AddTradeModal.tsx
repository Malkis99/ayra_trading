"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { AlertTriangle, Brain, Camera, Clock, Compass, Gauge, Star as StarIcon, X } from "lucide-react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import {
  Account,
  Trade,
  TradeDirection,
  TradeSession,
  AccountCurrency,
  AccountType,
  RuleCheckValue,
  INSTRUMENT_AUTOCOMPLETE,
  EMOTIONS_CATALOG,
  MISTAKES_CATALOG,
  SESSIONS_CATALOG,
} from "@/lib/journal/types";
import { getLocalDateString } from "@/lib/date-utils";
import { calculateProcessScore } from "@/lib/journal/process-score";
import { canReviewScore } from "@/lib/journal/score-review";
import { TradeRuleName, TradeRuleStatus } from "./journal/TradeRuleStatus";
import tradesPresentation from "./journal/TradesPresentation.module.css";
import {
  parseNumberInput,
  normalizeInstrument,
  calculateRMultiple,
  determineTradeResult,
  validateTradeInputs,
  TradeValidationErrors,
} from "@/lib/journal/calc";
import { predictPreTradeUsage, getPhaseTrades, calculatePropMetrics } from "@/lib/journal/prop";
import { evaluatePropToastAlert } from "@/lib/journal/prop-toast";
import { AttachmentManager } from "@/components/journal/AttachmentManager";
import { dirtyFormRegistry } from "@/lib/auth/space-channel";
import { AppStorage } from "@/lib/storage";
import { formatString } from "@/lib/i18n";
import {
  Autocomplete,
  Button,
  ChipMultiSelect,
  DateTimePicker,
  Drawer,
  FormSection,
  Input,
  LabelAction,
  NumberInput,
  Segmented,
  Select,
  StarRating,
  Textarea,
  toLocalDateTime,
} from "@/components/ui";
import { defaultAccountId } from "@/lib/journal/preferences";
import { editorInstant, editorTime, editorTimeZone } from "@/lib/journal/editor-time";
import { validEditorNumber } from "@/lib/journal/editor-number";
import { defaultRiskPercent, realizedR } from "@/lib/journal/professional-trades";
import { RiskTradePreview } from "./journal/risk/RiskTradePreview";
import { useRisk } from "@/lib/journal/risk/use-risk";
import { prepareTradeRisk,finalizeTradeRisk,type RiskTicket } from "@/lib/journal/risk/trade-receipt";
import { riskScopeTicket } from "@/lib/journal/risk/store";
import type { RiskReceipt } from "@/lib/journal/risk/types";
import { assignedRisk } from "@/lib/journal/risk/model";

interface AddTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTrade?: Trade | null;
  /** Pre-filled opening time for a new trade ("YYYY-MM-DDTHH:mm"), e.g. from a calendar day. */
  initialOpenedAt?: string;
}

const DRAFT_KEY = "ayra_trade_draft";
/** Ticker examples (data, not translatable text). */
const INSTRUMENT_PLACEHOLDER = `${INSTRUMENT_AUTOCOMPLETE[0]}, ${INSTRUMENT_AUTOCOMPLETE[5]}...`;
type SectionId = "time" | "risk" | "context" | "psychology" | "screenshots" | "execution";
const SECTION_IDS: SectionId[] = ["time", "risk", "context", "psychology", "screenshots", "execution"];

type Draft = {
  activeTradeId: string;
  accountId: string;
  instrument: string;
  direction: TradeDirection;
  openedAt: string;
  closedAt: string;
  pnlInput: string;
  rInput: string;
  rMode?: "auto" | "manual";
  riskPercentInput?: string;
  entryPrice: string;
  exitPrice: string;
  stopLoss: string;
  takeProfit: string;
  size: string;
  fees: string;
  riskAmount: string;
  session: TradeSession | "";
  emotions: string[];
  entryReason: string;
  mistakes: string[];
  executionRating: number;
  notes: string;
  strategyId: string;
  ruleChecks: Record<string, RuleCheckValue>;
  attachmentIds: string[];
};

function readDraft(): Draft | null {
  try {
    const raw = AppStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function clearDraft() {
  try {
    AppStorage.removeItem(DRAFT_KEY);
  } catch {}
}

const numOrEmpty = (n: number | undefined | null) => (n != null ? String(n) : "");

/**
 * Add / edit trade: right drawer on desktop, bottom sheet on phones.
 * Quick entry on top, details in accordion sections; draft autosave, Ctrl+Enter saves, Esc closes.
 * Existing R/process/prop/reward rules are retained; time validation and confirmed local persistence guard the save.
 */
export function AddTradeModal({ isOpen, onClose, initialTrade, initialOpenedAt }: AddTradeModalProps) {
  const { dict, showToast } = useApp();
  const t = dict.journal.addTradeModal;
  const p = dict.journal.professional;
  const { recordTrade } = useGame();
  const {
    accounts,
    trades,
    strategies,
    lastSelectedAccountId,
    lastSelectedInstrument,
    preferences,
    saveTrade,
    saveAccount,
    getTradingPlan,
  } = useJournal();
  const { gameState } = useGame();
  const personalRisk = useRisk();
  const [pendingRisk,setPendingRisk] = useState<{receipt:RiskReceipt|null;trade:Trade;ticket:RiskTicket}|null>(null);
  const [riskAcknowledged,setRiskAcknowledged] = useState(false);
  useEffect(()=>{if(!isOpen){setPendingRisk(null);setRiskAcknowledged(false);}},[isOpen]);

  const todayStr = getLocalDateString(new Date(), gameState.profile?.timezone);
  const todayPlan = getTradingPlan(todayStr);
  const todayTradesCount = trades.filter((tr) => tr.openedAt.startsWith(todayStr)).length;
  const planMaxTrades = todayPlan?.limits?.maxTrades;

  const activeStrategies = strategies.filter((s) => !s.archivedAt || s.id === initialTrade?.strategyId);
  const activeAccounts = accounts.filter((a) => !a.archivedAt || a.id === initialTrade?.accountId);

  const recentInstruments = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    [...trades]
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .forEach((tr) => {
        if (!seen.has(tr.instrument) && out.length < 5) {
          seen.add(tr.instrument);
          out.push(tr.instrument);
        }
      });
    return out;
  }, [trades]);

  // Quick Account inline creation state
  const [showQuickAccount, setShowQuickAccount] = useState(false);
  const [quickAccName, setQuickAccName] = useState("");
  const [quickAccType, setQuickAccType] = useState<AccountType>("personal");
  const [quickAccCurrency, setQuickAccCurrency] = useState<AccountCurrency>("USD");

  // Trade Form state
  const [accountId, setAccountId] = useState<string>("");
  const [instrument, setInstrument] = useState<string>("");
  const [direction, setDirection] = useState<TradeDirection>("long");
  const [openedAt, setOpenedAt] = useState<string>("");
  const [closedAt, setClosedAt] = useState<string>("");
  const [pnlInput, setPnlInput] = useState<string>("");
  const [rInput, setRInput] = useState<string>("");
  const [rMode, setRMode] = useState<"auto" | "manual">("auto");
  const [riskPercentInput, setRiskPercentInput] = useState("1");
  const [entryPrice, setEntryPrice] = useState<string>("");
  const [exitPrice, setExitPrice] = useState<string>("");
  const [stopLoss, setStopLoss] = useState<string>("");
  const [takeProfit, setTakeProfit] = useState<string>("");
  const [size, setSize] = useState<string>("");
  const [fees, setFees] = useState<string>("");
  const [riskAmount, setRiskAmount] = useState<string>("");
  const [session, setSession] = useState<TradeSession | "">("");
  const [emotions, setEmotions] = useState<string[]>([]);
  const [entryReason, setEntryReason] = useState<string>("");
  const [mistakes, setMistakes] = useState<string[]>([]);
  const [executionRating, setExecutionRating] = useState<number>(0);
  const [notes, setNotes] = useState<string>("");
  const [strategyId, setStrategyId] = useState<string>("");
  const [ruleChecks, setRuleChecks] = useState<Record<string, RuleCheckValue>>({});
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [activeTradeId, setActiveTradeId] = useState<string>("");

  const [openSections, setOpenSections] = useState<Record<SectionId, boolean>>({
    time: false,
    risk: false,
    context: false,
    psychology: false,
    screenshots: false,
    execution: false,
  });
  const [draftRestored, setDraftRestored] = useState(false);
  const draftReady = useRef(false);

  const [errors, setErrors] = useState<TradeValidationErrors & Partial<Record<"rMultiple" | "fees" | "size" | "takeProfit" | "riskPercent", string>>>({});
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const datePanel = useRef<HTMLDivElement>(null);
  const [datePicker, setDatePicker] = useState<"open" | "close" | null>(null);
  const timeValidity = useRef({ open: true, close: true });
  const editSpace = useRef(AppStorage.getActiveSpaceId());
  const nowInstants = useRef<{ open?: string; close?: string }>({});
  const deviceZone = editorTimeZone();
  const validationFrame = useRef<number | null>(null);
  useEffect(() => () => { if (validationFrame.current !== null) cancelAnimationFrame(validationFrame.current); }, []);
  const focusInvalid = () => {
    if (validationFrame.current !== null) cancelAnimationFrame(validationFrame.current);
    validationFrame.current = requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="add-trade-drawer"] [aria-invalid="true"], [data-testid="add-trade-drawer"] [data-invalid="true"]')?.focus());
  };
  const [isDuplicateWarning, setIsDuplicateWarning] = useState(false);

  const getCurrentLocalIso = () => { const now = new Date(); nowInstants.current.open = now.toISOString(); return toLocalDateTime(now); };

  const applyDraft = (d: Draft) => {
    setActiveTradeId(d.activeTradeId);
    setAccountId(d.accountId);
    setInstrument(d.instrument);
    setDirection(d.direction);
    setOpenedAt(d.openedAt);
    setClosedAt(d.closedAt);
    setPnlInput(d.pnlInput);
    setRInput(d.rInput);
    setRMode(d.rMode ?? (d.rInput ? "manual" : "auto"));
    setRiskPercentInput(d.riskPercentInput ?? "");
    setEntryPrice(d.entryPrice);
    setExitPrice(d.exitPrice);
    setStopLoss(d.stopLoss);
    setTakeProfit(d.takeProfit);
    setSize(d.size);
    setFees(d.fees);
    setRiskAmount(d.riskAmount);
    setSession(d.session);
    setEmotions(d.emotions ?? []);
    setEntryReason(d.entryReason);
    setMistakes(d.mistakes ?? []);
    setExecutionRating(d.executionRating ?? 0);
    setNotes(d.notes);
    setStrategyId(d.strategyId);
    setRuleChecks(d.ruleChecks ?? {});
    setAttachmentIds(d.attachmentIds ?? []);
  };

  const resetFields = (riskDefault = defaultRiskPercent(todayPlan?.limits?.maxRiskPerTrade)) => {
    setPnlInput("");
    setRInput("");
    setRMode("auto");
    setRiskPercentInput(String(riskDefault));
    setEntryPrice("");
    setExitPrice("");
    setStopLoss("");
    setTakeProfit("");
    setSize("");
    setFees("");
    setRiskAmount("");
    setSession("");
    setEmotions([]);
    setEntryReason("");
    setMistakes([]);
    setExecutionRating(0);
    setNotes("");
    setClosedAt("");
  };

  useEffect(() => {
    if (!isOpen) {
      draftReady.current = false;
      return;
    }
    setDraftRestored(false);
    setDatePicker(null); timeValidity.current = { open: true, close: true };
    nowInstants.current = {};
    editSpace.current = AppStorage.getActiveSpaceId();
    saving.current = false; setIsSaving(false);

    if (initialTrade) {
      setAccountId(initialTrade.accountId);
      setInstrument(initialTrade.instrument);
      setDirection(initialTrade.direction);
      // Local time, the same format the picker edits (the old code used UTC here and shifted the time on every edit).
      setOpenedAt(initialTrade.openedAt ? editorTime(initialTrade.openedAt) : "");
      setClosedAt(initialTrade.closedAt ? editorTime(initialTrade.closedAt) : "");
      setPnlInput(numOrEmpty(initialTrade.pnlMoney));
      setRInput(numOrEmpty(initialTrade.rMultiple));
      setRMode("manual");
      setRiskPercentInput(numOrEmpty(initialTrade.riskPercent));
      setEntryPrice(numOrEmpty(initialTrade.entryPrice));
      setExitPrice(numOrEmpty(initialTrade.exitPrice));
      setStopLoss(numOrEmpty(initialTrade.stopLoss));
      setTakeProfit(numOrEmpty(initialTrade.takeProfit));
      setSize(numOrEmpty(initialTrade.size));
      setFees(numOrEmpty(initialTrade.fees));
      setRiskAmount(numOrEmpty(initialTrade.riskAmount));
      setSession(initialTrade.session || "");
      setEmotions(initialTrade.emotions || []);
      setEntryReason(initialTrade.entryReason || "");
      setMistakes(initialTrade.mistakes || []);
      setExecutionRating(initialTrade.executionRating || 0);
      setNotes(initialTrade.notes || "");
      setStrategyId(initialTrade.strategyId || "");
      setRuleChecks(initialTrade.ruleChecks || {});
      setAttachmentIds(initialTrade.attachmentIds || []);
      setActiveTradeId(initialTrade.id);
      setOpenSections({
        time: Boolean(initialTrade.closedAt || initialTrade.entryPrice != null || initialTrade.exitPrice != null),
        risk: Boolean(initialTrade.riskAmount != null || initialTrade.size != null || initialTrade.fees != null),
        context: Boolean(initialTrade.session || initialTrade.strategyId),
        psychology: Boolean(initialTrade.emotions?.length || initialTrade.mistakes?.length || initialTrade.entryReason),
        screenshots: Boolean(initialTrade.attachmentIds?.length),
        execution: Boolean(initialTrade.executionRating || initialTrade.notes),
      });
    } else {
      const draft = !initialOpenedAt ? readDraft() : null;
      if (draft) {
        applyDraft(draft);
        setDraftRestored(true);
      } else {
        setActiveTradeId(`tr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
        // «Settings → Journal»: the main account if set and active, else the last used, else the first
        const defaultAcc = defaultAccountId(preferences, lastSelectedAccountId, activeAccounts);
        setAccountId(defaultAcc);
        setInstrument(lastSelectedInstrument || "");
        setDirection("long");
        setOpenedAt(initialOpenedAt || getCurrentLocalIso());
        const initialInstant = initialOpenedAt ? editorInstant(initialOpenedAt).iso : undefined;
        const openingPlan = initialInstant ? getTradingPlan(getLocalDateString(new Date(initialInstant), gameState.profile?.timezone)) : initialOpenedAt ? undefined : todayPlan;
        resetFields(defaultRiskPercent(openingPlan?.limits?.maxRiskPerTrade));
        setSession(preferences.defaultSession ?? "");
        setStrategyId("");
        setRuleChecks({});
        setAttachmentIds([]);
      }
      setOpenSections({ time: false, risk: false, context: false, psychology: false, screenshots: false, execution: false });
    }

    setShowQuickAccount(activeAccounts.length === 0);
    setErrors({});
    setIsDuplicateWarning(false);
    draftReady.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTrade]);

  const isDirty = Boolean(
    instrument.trim() ||
      pnlInput.trim() ||
      rInput.trim() ||
      notes.trim() ||
      entryReason.trim() ||
      emotions.length ||
      mistakes.length ||
      executionRating ||
      attachmentIds.length
  );

  // Draft autosave for new trades
  useEffect(() => {
    if (!isOpen || initialTrade || !draftReady.current) return;
    const timer = setTimeout(() => {
      if (!isDirty) {
        clearDraft();
        return;
      }
      const draft: Draft = {
        activeTradeId,
        accountId,
        instrument,
        direction,
        openedAt,
        closedAt,
        pnlInput,
        rInput,
        rMode,
        riskPercentInput,
        entryPrice,
        exitPrice,
        stopLoss,
        takeProfit,
        size,
        fees,
        riskAmount,
        session,
        emotions,
        entryReason,
        mistakes,
        executionRating,
        notes,
        strategyId,
        ruleChecks,
        attachmentIds,
      };
      try {
        AppStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {}
    }, 400);
    return () => clearTimeout(timer);
  }, [
    isOpen,
    initialTrade,
    isDirty,
    activeTradeId,
    accountId,
    instrument,
    direction,
    openedAt,
    closedAt,
    pnlInput,
    rInput,
    rMode,
    riskPercentInput,
    entryPrice,
    exitPrice,
    stopLoss,
    takeProfit,
    size,
    fees,
    riskAmount,
    session,
    emotions,
    entryReason,
    mistakes,
    executionRating,
    notes,
    strategyId,
    ruleChecks,
    attachmentIds,
  ]);

  useEffect(() => {
    if (!isOpen) {
      dirtyFormRegistry.unregisterForm("add_trade_modal");
      return;
    }
    dirtyFormRegistry.updateForm(
      "add_trade_modal",
      Boolean(instrument.trim() || pnlInput.trim() || rInput.trim() || notes.trim() || entryReason.trim()),
      async () => {
        return { success: await handleSaveRef.current(false) };
      },
      () => `${instrument} ${pnlInput} ${rInput} ${notes}`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, instrument, pnlInput, rInput, notes, entryReason]);

  // Check duplicate warning whenever key fields change
  useEffect(() => {
    if (!isOpen || !accountId || !instrument || !openedAt) {
      setIsDuplicateWarning(false);
      return;
    }
    const normalizedInst = normalizeInstrument(instrument);
    const instant = editorInstant(openedAt, nowInstants.current.open ?? initialTrade?.openedAt);
    const openedMs = instant.iso ? Date.parse(instant.iso) : NaN;
    if (isNaN(openedMs)) {
      setIsDuplicateWarning(false);
      return;
    }
    const hasDuplicate = trades.some((tr) => {
      if (initialTrade && tr.id === initialTrade.id) return false;
      if (tr.accountId !== accountId || tr.instrument !== normalizedInst || tr.direction !== direction) return false;
      const tOpenedMs = new Date(tr.openedAt).getTime();
      return !isNaN(tOpenedMs) && Math.abs(tOpenedMs - openedMs) <= 60000;
    });
    setIsDuplicateWarning(hasDuplicate);
  }, [isOpen, accountId, instrument, direction, openedAt, trades, initialTrade]);

  const handleCreateQuickAccount = (e?: React.FormEvent) => {
    e?.preventDefault();
    const newAcc: Account = {
      id: `acc_${Date.now()}`,
      name: quickAccName.trim() || null,
      type: quickAccType,
      currency: quickAccCurrency,
      platform: "manual",
      createdAt: new Date().toISOString(),
    };
    saveAccount(newAcc);
    setAccountId(newAcc.id);
    setShowQuickAccount(false);
    showToast(dict.journal.accountsTab.accountSavedToast);
  };

  const handleSave = async (addAnother = false): Promise<boolean> => {
    if (saving.current || !isOpen || editSpace.current !== AppStorage.getActiveSpaceId()) return false;
    const opening = editorInstant(openedAt, nowInstants.current.open ?? initialTrade?.openedAt);
    const closing = closedAt ? editorInstant(closedAt, nowInstants.current.close ?? initialTrade?.closedAt) : null;
    const validation = validateTradeInputs({
      accountId,
      instrument,
      openedAt: opening.iso ?? "",
      closedAt: closing?.iso,
    });
    if (opening.error) validation.openedAt = opening.error;
    if (closing?.error) validation.closedAt = closing.error;
    if (!timeValidity.current.open) validation.openedAt = "invalidTime";
    if (!timeValidity.current.close) validation.closedAt = "invalidTime";
    if (!accounts.some(a => a.id === accountId && (!a.archivedAt || a.id === initialTrade?.accountId))) validation.accountId = "required";

    const numeric = { pnlMoney: pnlInput, rMultiple: rMode === "manual" ? rInput : "", riskAmount, riskPercent: riskPercentInput, entryPrice, exitPrice, stopLoss, takeProfit, size, fees };
    const numberErrors = Object.fromEntries(Object.entries(numeric).filter(([, raw]) => !validEditorNumber(raw)).map(([key]) => [key, "invalidNumber"]));
    if ((parseNumberInput(riskAmount) ?? 0) < 0) numberErrors.riskAmount = "invalidNumber";
    if ((parseNumberInput(riskPercentInput) ?? 0) < 0) numberErrors.riskPercent = "invalidNumber";
    if (Object.keys(numberErrors).length) {
      setErrors({ ...validation, ...numberErrors });
      setOpenSections(s => ({ ...s, time: true, risk: true }));
      focusInvalid();
      return false;
    }

    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      if (validation.openedAt || validation.closedAt) setOpenSections((s) => ({ ...s, time: true }));
      focusInvalid();
      return false;
    }

    const normInst = normalizeInstrument(instrument);
    const parsedPnl = parseNumberInput(pnlInput);
    const parsedRisk = parseNumberInput(riskAmount);
    const parsedEntry = parseNumberInput(entryPrice);
    const parsedExit = parseNumberInput(exitPrice);
    const parsedSL = parseNumberInput(stopLoss);
    const parsedTP = parseNumberInput(takeProfit);
    const parsedSize = parseNumberInput(size);
    const parsedFees = parseNumberInput(fees);
    let parsedR = rMode === "manual" ? parseNumberInput(rInput) : realizedR(parsedPnl, parsedRisk);

    const unchangedFinancialInputs = initialTrade && rMode === "manual" && pnlInput === numOrEmpty(initialTrade.pnlMoney) && rInput === numOrEmpty(initialTrade.rMultiple) && riskAmount === numOrEmpty(initialTrade.riskAmount) && entryPrice === numOrEmpty(initialTrade.entryPrice) && exitPrice === numOrEmpty(initialTrade.exitPrice) && stopLoss === numOrEmpty(initialTrade.stopLoss);
    if (unchangedFinancialInputs) parsedR = initialTrade.rMultiple ?? null;
    const calculatedResult = unchangedFinancialInputs ? initialTrade.result : determineTradeResult({ pnlMoney: parsedPnl, rMultiple: parsedR });

    const nowIso = new Date().toISOString();
    const unchangedStatusFields = initialTrade && rMode === "manual" && closedAt === (initialTrade.closedAt ? editorTime(initialTrade.closedAt) : "") && pnlInput === numOrEmpty(initialTrade.pnlMoney) && rInput === numOrEmpty(initialTrade.rMultiple) && exitPrice === numOrEmpty(initialTrade.exitPrice);
    const isClosed = unchangedStatusFields ? initialTrade.status === "closed" : initialTrade?.status === "closed" || Boolean(closedAt || parsedPnl !== null || parsedR !== null || parsedExit !== null);
    // Missing historical close time stays unknown. A result does not prove an execution timestamp.
    const resolvedClosedAt = closing?.iso;

    const selectedStrategy = strategies.find((s) => s.id === strategyId) || null;
    const selectedAccount = accounts.find((a) => a.id === accountId) || null;
    const unchangedAssessment = initialTrade && accountId === initialTrade.accountId && strategyId === (initialTrade.strategyId ?? "") && riskAmount === numOrEmpty(initialTrade.riskAmount) && stopLoss === numOrEmpty(initialTrade.stopLoss) && session === (initialTrade.session ?? "") && JSON.stringify(ruleChecks) === JSON.stringify(initialTrade.ruleChecks ?? {}) && JSON.stringify(mistakes) === JSON.stringify(initialTrade.mistakes ?? []);

    const tempTrade: Trade = {
      ...initialTrade,
      id: activeTradeId || initialTrade?.id || `tr_${Date.now()}`,
      accountId,
      instrument: normInst,
      direction,
      status: isClosed ? "closed" : "open",
      openedAt: opening.iso!,
      closedAt: resolvedClosedAt,
      entryPrice: initialTrade && entryPrice === numOrEmpty(initialTrade.entryPrice) ? initialTrade.entryPrice : parsedEntry ?? undefined,
      exitPrice: initialTrade && exitPrice === numOrEmpty(initialTrade.exitPrice) ? initialTrade.exitPrice : parsedExit ?? undefined,
      stopLoss: initialTrade && stopLoss === numOrEmpty(initialTrade.stopLoss) ? initialTrade.stopLoss : parsedSL ?? undefined,
      takeProfit: initialTrade && takeProfit === numOrEmpty(initialTrade.takeProfit) ? initialTrade.takeProfit : parsedTP ?? undefined,
      size: initialTrade && size === numOrEmpty(initialTrade.size) ? initialTrade.size : parsedSize ?? undefined,
      fees: initialTrade && fees === numOrEmpty(initialTrade.fees) ? initialTrade.fees : parsedFees ?? undefined,
      riskAmount: initialTrade && riskAmount === numOrEmpty(initialTrade.riskAmount) ? initialTrade.riskAmount : parsedRisk ?? undefined,
      riskPercent: initialTrade && riskPercentInput === numOrEmpty(initialTrade.riskPercent) ? initialTrade.riskPercent : parseNumberInput(riskPercentInput) ?? undefined,
      pnlMoney: initialTrade && pnlInput === numOrEmpty(initialTrade.pnlMoney) ? initialTrade.pnlMoney : parsedPnl ?? undefined,
      rMultiple: unchangedFinancialInputs ? initialTrade.rMultiple : parsedR ?? undefined,
      result: calculatedResult,
      strategyId: strategyId || null,
      strategyVersion: initialTrade && strategyId === (initialTrade.strategyId ?? "") ? initialTrade.strategyVersion : selectedStrategy?.version ?? null,
      ruleChecks,
      session: session || undefined,
      emotions,
      entryReason: initialTrade && entryReason === (initialTrade.entryReason ?? "") ? initialTrade.entryReason : entryReason.slice(0, 500) || undefined,
      mistakes,
      executionRating: initialTrade && executionRating === (initialTrade.executionRating ?? 0) ? initialTrade.executionRating : executionRating || undefined,
      notes: initialTrade && notes === (initialTrade.notes ?? "") ? initialTrade.notes : notes.slice(0, 1000) || undefined,
      verification: initialTrade?.verification ?? "unverified",
      source: initialTrade?.source ?? "manual",
      attachmentIds,
      createdAt: initialTrade?.createdAt || nowIso,
      updatedAt: nowIso,
      schemaVersion: initialTrade?.schemaVersion ?? 3,
    };

    const psRes = calculateProcessScore(tempTrade, selectedStrategy, selectedAccount, nowIso);
    const preserveAssessment = initialTrade && (unchangedAssessment || (strategyId === (initialTrade.strategyId ?? "") && !canReviewScore(initialTrade, selectedStrategy)));
    const tradeToSave: Trade = { ...tempTrade, processScore: preserveAssessment ? initialTrade.processScore : psRes.score, processScoreSnapshot: preserveAssessment ? initialTrade.processScoreSnapshot : psRes.snapshot };

    const prevMetrics = selectedAccount?.propRules ? calculatePropMetrics(selectedAccount, trades) : undefined;

    saving.current = true; setIsSaving(true);
    try {
    const riskTicket=riskScopeTicket();
    let riskReceipt:RiskReceipt|null=null,riskFailure=false;
    if(personalRisk.row?.bundle.systems.length&&selectedAccount) {
      try {riskReceipt=await prepareTradeRisk({account:selectedAccount,trade:tradeToSave,trades,timezone:gameState.profile?.timezone||"UTC",plan:getTradingPlan(getLocalDateString(new Date(tradeToSave.openedAt),gameState.profile?.timezone))},riskTicket,riskAcknowledged);}
      catch{riskFailure=true;}
    }
    if(!riskTicket.active())return false;
    await Promise.resolve(saveTrade(tradeToSave));
    if (editSpace.current !== AppStorage.getActiveSpaceId()||!riskTicket.active()) return false;
    if(riskReceipt) {try{await finalizeTradeRisk(riskReceipt,tradeToSave,riskTicket);}catch{riskFailure=true;}}
    if(!riskTicket.active())return false;
    if(riskFailure&&riskTicket.active())setPendingRisk({receipt:riskReceipt,trade:tradeToSave,ticket:riskTicket});
    if (!initialTrade) clearDraft();

    let propToastText = "";
    if (selectedAccount && selectedAccount.propRules) {
      const updatedTradesList = [...trades.filter((tr) => tr.id !== tradeToSave.id), tradeToSave];
      const currMetrics = calculatePropMetrics(selectedAccount, updatedTradesList);
      const { alert } = evaluatePropToastAlert(selectedAccount, prevMetrics, currMetrics);
      if (alert) {
        const roundedPct = Math.round(alert.usedPct);
        const toasts = dict.journal.propRules.toasts;
        if (alert.limitType === "dailyLoss") {
          if (alert.level === "caution") propToastText = toasts.dailyLossCaution.replace("{pct}", String(roundedPct));
          else if (alert.level === "close") propToastText = toasts.dailyLossClose.replace("{pct}", String(roundedPct));
          else if (alert.level === "reached") propToastText = toasts.dailyLossReached;
        } else if (alert.limitType === "totalDrawdown") {
          if (alert.level === "caution") propToastText = toasts.totalDrawdownCaution.replace("{pct}", String(roundedPct));
          else if (alert.level === "close") propToastText = toasts.totalDrawdownClose.replace("{pct}", String(roundedPct));
          else if (alert.level === "reached") propToastText = toasts.totalDrawdownReached;
        }
      }
    }

    // Only a new trade can earn anything: an edit is not a new action (owner decision 2026-10-27)
    const rewardRes = initialTrade
      ? { xpAwarded: 0, questClosed: false, leveledUp: false, newLevel: undefined, newlyUnlocked: [] as string[] }
      : recordTrade(tradeToSave, trades);

    if (propToastText) {
      // a prop-limit warning: a reward message never replaces it (lib/toast-queue)
      showToast(propToastText, undefined, undefined, "risk");
    } else if (rewardRes.xpAwarded > 0) {
      showToast(`+${rewardRes.xpAwarded} XP (${dict.stats.trading})`);
    } else if (rewardRes.leveledUp) {
      showToast(`Level up! Lv ${rewardRes.newLevel}`);
    } else {
      showToast(initialTrade ? t.tradeUpdatedToast : t.tradeSavedToast);
    }

    if (riskFailure) {
      showToast(dict.risk.receiptFailed,undefined,undefined,"risk");
    } else if (addAnother) {
      // Keep account & instrument, new id for the next trade
      resetFields();
      setOpenedAt(getCurrentLocalIso());
      setAttachmentIds([]);
      setRuleChecks({});
      setActiveTradeId(`tr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
      setErrors({});
    } else {
      onClose();
    }
    return true;
    } catch {
      setErrors(prev => ({ ...prev, general: "saveFailed" }));
      return false;
    } finally { saving.current = false; setIsSaving(false); }
  };

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleSaveRef.current(false);
    }
  }, []);

  if (!isOpen) return null;

  const toggleSection = (id: SectionId) => setOpenSections((s) => ({ ...s, [id]: !s[id] }));
  const allOpen = SECTION_IDS.every((id) => openSections[id]);
  const filled = (n: number) => (n > 0 ? formatString(t.filledCount, { count: n }) : undefined);
  const countFilled = (...values: unknown[]) =>
    values.filter((v) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : Boolean(v))).length;

  const accountOptions = activeAccounts.map((a) => ({
    value: a.id,
    label: `${a.name || dict.journal.accountsTab.mainAccountDefaultName} (${a.currency})`,
    description: a.type === "prop" ? dict.journal.accountsTab.typeProp : a.type === "demo" ? dict.journal.accountsTab.typeDemo : undefined,
  }));
  const selectedAccount = accounts.find((a) => a.id === accountId);
  const originalCurrency = accounts.find(a => a.id === initialTrade?.accountId)?.currency;
  const currencyUnit = selectedAccount?.currency === "USD" || !selectedAccount ? "$" : selectedAccount.currency;
  const selectedStrategy = activeStrategies.find((s) => s.id === strategyId);
  const riskOpening=editorInstant(openedAt,nowInstants.current.open??initialTrade?.openedAt).iso;
  const riskVersion=personalRisk.row&&riskOpening?assignedRisk(personalRisk.row.bundle,accountId,riskOpening)?.version:null;
  const riskPreviewTrade:Trade|null=selectedAccount&&riskOpening?{
    id:activeTradeId||initialTrade?.id||"preview",accountId,instrument:normalizeInstrument(instrument),direction,status:"open",result:"breakeven",openedAt:riskOpening,createdAt:initialTrade?.createdAt??riskOpening,updatedAt:riskOpening,verification:"unverified",source:"manual",schemaVersion:initialTrade?.schemaVersion??3,
    riskPercent:parseNumberInput(riskPercentInput)??undefined,riskAmount:parseNumberInput(riskAmount)??undefined,entryPrice:parseNumberInput(entryPrice)??undefined,stopLoss:parseNumberInput(stopLoss)??undefined,takeProfit:parseNumberInput(takeProfit)??undefined,session:session||undefined,strategyId:strategyId||null,emotions:[],mistakes:[],
  }:null;

  const preTrade = (() => {
    if (!selectedAccount || !selectedAccount.propRules || !selectedAccount.propRules.startedAt) return null;
    const riskVal = parseNumberInput(riskAmount);
    if (!riskVal || riskVal <= 0) return null;
    const phaseTrades = getPhaseTrades(trades, selectedAccount.propRules, selectedAccount.id);
    const instant = editorInstant(openedAt, nowInstants.current.open ?? initialTrade?.openedAt);
    if (!instant.iso) return null;
    return predictPreTradeUsage(selectedAccount, phaseTrades, riskVal, initialTrade?.id, new Date(instant.iso));
  })();

  const footer = showQuickAccount || activeAccounts.length === 0 ? undefined : (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="flex-1" disabled={isSaving||!!pendingRisk} onClick={e => { if (e.detail < 2) void handleSave(false); }}>
          {isSaving ? t.editorSaving : t.saveBtn}
        </Button>
        {!initialTrade && (
          <Button variant="secondary" disabled={isSaving||!!pendingRisk} onClick={e => { if (e.detail < 2) void handleSave(true); }}>
            {t.saveAndAddAnotherBtn}
          </Button>
        )}
      </div>
      {errors.general && <p className="text-sm text-danger" role="alert">{t.editorSaveError}</p>}
      {pendingRisk&&<div role="alert" className="space-y-2 text-xs text-amber-300"><p>{dict.risk.receiptFailed}</p><Button variant="secondary" disabled={isSaving} onClick={()=>void(async()=>{
        const pending=pendingRisk,account=accounts.find(account=>account.id===pending.trade.accountId);if(!account||!pending.ticket.active())return;
        setIsSaving(true);
        try{const receipt=pending.receipt??await prepareTradeRisk({account,trade:pending.trade,trades,timezone:gameState.profile?.timezone||"UTC",plan:getTradingPlan(getLocalDateString(new Date(pending.trade.openedAt),gameState.profile?.timezone))},pending.ticket);if(receipt)await finalizeTradeRisk(receipt,pending.trade,pending.ticket);if(pending.ticket.active()){setPendingRisk(null);showToast(dict.risk.receiptSaved);onClose();}}
        catch{if(pending.ticket.active())showToast(dict.risk.receiptFailed);}finally{if(pending.ticket.active())setIsSaving(false);}
      })()}>{dict.risk.retryReceipt}</Button></div>}
      <p className="hidden text-center text-xs text-mu md:block">{t.shortcutHint}</p>
    </div>
  );

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={initialTrade ? t.editTitle : t.title}
      className={tradesPresentation.editor}
      closeLabel={t.closeLabel}
      footer={footer}
      data-testid="add-trade-drawer"
    >
      <div className="space-y-5" onKeyDown={onKeyDown} aria-busy={isSaving}>
        {riskPreviewTrade&&selectedAccount&&<RiskTradePreview context={{account:selectedAccount,trade:riskPreviewTrade,trades,timezone:gameState.profile?.timezone||"UTC",plan:getTradingPlan(getLocalDateString(new Date(riskPreviewTrade.openedAt),gameState.profile?.timezone))}}/>}
        {personalRisk.error&&<p role="alert" className="text-xs text-amber-300">{dict.risk.readOnly}</p>}
        {riskVersion?.rules.some(rule=>rule.enabled&&rule.reaction==="confirm")&&<label className="flex items-start gap-2 text-xs text-mu"><input type="checkbox" checked={riskAcknowledged} onChange={event=>setRiskAcknowledged(event.target.checked)}/>{dict.risk.confirmAck}</label>}
        {draftRestored && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-vi/40 bg-vi/10 px-3 py-2 text-sm text-tx" role="status">
            <span>{t.draftRestored}</span>
            <button
              type="button"
              onClick={() => {
                clearDraft();
                setDraftRestored(false);
                resetFields();
                setInstrument("");
                setOpenedAt(getCurrentLocalIso());
                setAttachmentIds([]);
                setRuleChecks({});
                setStrategyId("");
                setActiveTradeId(`tr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
              }}
              className="inline-flex min-h-[36px] items-center gap-1 rounded px-2 text-xs font-semibold text-vi hover:bg-vi/10"
            >
              <X size={14} aria-hidden="true" />
              {t.draftDiscard}
            </button>
          </div>
        )}

        {planMaxTrades != null && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-s2/60 px-3 py-2 text-xs">
            <span className="font-medium text-mu">
              {dict.journal.planLimitInfo.replace("{max}", String(planMaxTrades)).replace("{current}", String(todayTradesCount))}
            </span>
            {todayTradesCount >= planMaxTrades && (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-300">
                {dict.journal.planLimitReached}
              </span>
            )}
          </div>
        )}

        {isDuplicateWarning && (
          <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200" role="status">
            <AlertTriangle size={16} aria-hidden="true" className="shrink-0" />
            <span>{t.duplicateWarning}</span>
          </div>
        )}

        {showQuickAccount || activeAccounts.length === 0 ? (
          <form onSubmit={handleCreateQuickAccount} className="space-y-4 rounded-lg border border-line bg-ink/40 p-4">
            <div>
              <h3 className="text-sm font-semibold text-tx">{t.quickAccountTitle}</h3>
              <p className="mt-0.5 text-xs text-mu">{t.noAccountsPrompt}</p>
            </div>
            <Input
              label={dict.journal.accountsTab.title}
              value={quickAccName}
              onChange={(e) => setQuickAccName(e.target.value)}
              placeholder={t.accountNamePlaceholder}
            />
            <div className="grid grid-cols-2 gap-3">
              <Select
                label={dict.journal.accountTypeLabel}
                value={quickAccType}
                onChange={setQuickAccType}
                options={[
                  { value: "personal" as AccountType, label: dict.journal.accountsTab.typePersonal },
                  { value: "prop" as AccountType, label: dict.journal.accountsTab.typeProp },
                  { value: "demo" as AccountType, label: dict.journal.accountsTab.typeDemo },
                ]}
              />
              <Select
                label={dict.journal.currencyLabel}
                value={quickAccCurrency}
                onChange={setQuickAccCurrency}
                options={(["USD", "EUR", "GBP", "GEL", "RUB", "UAH", "KZT", "USDT"] as AccountCurrency[]).map((c) => ({ value: c, label: c }))}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1">
                {t.createAccountBtn}
              </Button>
              {activeAccounts.length > 0 && (
                <Button variant="ghost" onClick={() => setShowQuickAccount(false)}>
                  {dict.deviceData.cancelBtn}
                </Button>
              )}
            </div>
          </form>
        ) : (
          <>
            {/* Quick entry */}
            <section className="space-y-4" aria-label={t.quickTitle}>
              <p className="text-xs text-mu">{t.editorRequired}</p>
              <Autocomplete
                label={t.instrumentLabel}
                value={instrument}
                onChange={(v) => setInstrument(v.toUpperCase())}
                recent={recentInstruments}
                suggestions={INSTRUMENT_AUTOCOMPLETE}
                placeholder={INSTRUMENT_PLACEHOLDER}
                inputClassName="uppercase font-semibold tracking-wide"
                error={errors.instrument ? dict.journal.errorRequired : undefined}
                data-testid="instrument-input"
              />
              <Segmented
                label={t.directionLabel}
                value={direction}
                onChange={setDirection}
                size="lg"
                options={[
                  { value: "long", label: t.directionLong, tone: "long" },
                  { value: "short", label: t.directionShort, tone: "short" },
                ]}
              />
              <div className="grid grid-cols-2 gap-3">
                <NumberInput
                  label={p.labels.pnl}
                  unit={currencyUnit}
                  signed
                  value={pnlInput}
                  onChange={(e) => setPnlInput(e.target.value)}
                  placeholder="150 / -50"
                  error={errors.pnlMoney ? t.editorNumberError : undefined}
                />
                <NumberInput
                  label={dict.journal.resultRLabel}
                  unit="R"
                  signed
                  value={rMode === "auto" ? numOrEmpty(realizedR(parseNumberInput(pnlInput), parseNumberInput(riskAmount))) : rInput}
                  onChange={(e) => { setRMode("manual"); setRInput(e.target.value); }}
                  placeholder="2.5 / -1"
                  error={errors.rMultiple ? t.editorNumberError : undefined}
                />
              </div>
              <p className="-mt-2 text-xs text-mu">{p.resultHint}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-mu" role="status">{rMode === "manual" ? p.manualR : realizedR(parseNumberInput(pnlInput), parseNumberInput(riskAmount)) === null ? p.needRisk : p.autoR}</span>
                {rMode === "manual" && <Button size="sm" variant="ghost" onClick={() => setRMode("auto")}>{p.enableAutoR}</Button>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <NumberInput label={p.labels.riskPercent} unit="%" value={riskPercentInput} onChange={event => setRiskPercentInput(event.target.value)} error={errors.riskPercent ? p.riskInvalid : undefined} />
                <NumberInput label={t.riskAmountLabel} unit={currencyUnit} value={riskAmount} onChange={event => setRiskAmount(event.target.value)} placeholder="—" error={errors.riskAmount ? p.riskInvalid : undefined} />
              </div>
              <p className="-mt-2 text-xs text-mu">{p.riskHint}</p>
              {selectedAccount?.propRules && !closedAt && (initialTrade?.status === "closed" || pnlInput.trim() || rInput.trim() || exitPrice.trim()) && <p className="text-xs text-amber-200" role="status">{t.editorPropCloseUnknown}</p>}
              <Select
                label={t.accountLabel}
                value={accountId}
                onChange={setAccountId}
                options={accountOptions}
                data-testid="account-select"
                error={errors.accountId ? dict.journal.errorRequired : undefined}
                labelAction={<LabelAction onClick={() => setShowQuickAccount(true)}>{dict.journal.newAccountBtn}</LabelAction>}
              />
              {initialTrade && originalCurrency && selectedAccount?.currency !== originalCurrency && <p className="text-xs text-amber-200" role="status">{t.editorCurrencyChange}</p>}
            </section>

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-mu">{t.modeDetailed}</span>
              <button
                type="button"
                onClick={() => {
                  const next = !allOpen;
                  setOpenSections({ time: next, risk: next, context: next, psychology: next, screenshots: next, execution: next });
                }}
                className="min-h-[36px] rounded px-2 text-xs font-semibold text-vi hover:bg-vi/10"
              >
                {allOpen ? t.collapseAll : t.expandAll}
              </button>
            </div>

            <div className="space-y-3">
              <FormSection
                title={t.sectionTimePrices}
                icon={<Clock size={18} />}
                open={openSections.time}
                onToggle={() => toggleSection("time")}
                summary={filled(countFilled(closedAt, entryPrice, exitPrice, stopLoss, takeProfit))}
              >
                <p className="text-xs text-mu">{t.editorTimeZone.replace("{zone}", deviceZone)}</p>
                <div className="grid items-start gap-3 md:grid-cols-2">
                  <DateTimePicker
                    label={t.openedAtLabel}
                    value={openedAt}
                    onChange={setOpenedAt}
                    data-testid="opened-at"
                    showNow={false}
                    panelContainer={datePanel}
                    open={datePicker === "open"}
                    onOpenChange={open => setDatePicker(current => open ? "open" : current === "open" ? null : current)}
                    onValidityChange={valid => { timeValidity.current.open = valid; }}
                    onNow={instant => { nowInstants.current.open = instant.toISOString(); }}
                    error={
                      errors.openedAt === "futureDate"
                        ? dict.journal.errorFutureDate
                        : errors.openedAt === "ambiguousTime"
                        ? t.editorAmbiguousTime
                        : errors.openedAt === "nonexistentTime"
                        ? t.editorNonexistentTime
                        : errors.openedAt === "invalidTime"
                        ? dict.forms.invalidTime
                        : errors.openedAt === "invalidDate"
                        ? dict.journal.errorInvalidDate
                        : undefined
                    }
                  />
                  <DateTimePicker
                    label={t.closedAtLabel}
                    value={closedAt}
                    onChange={setClosedAt}
                    clearable
                    showNow={false}
                    data-testid="closed-at"
                    panelContainer={datePanel}
                    open={datePicker === "close"}
                    onOpenChange={open => setDatePicker(current => open ? "close" : current === "close" ? null : current)}
                    onValidityChange={valid => { timeValidity.current.close = valid; }}
                    onNow={instant => { nowInstants.current.close = instant.toISOString(); }}
                    error={errors.closedAt === "closedBeforeOpened" ? dict.journal.errorClosedBeforeOpened : errors.closedAt === "ambiguousTime" ? t.editorAmbiguousTime : errors.closedAt === "nonexistentTime" ? t.editorNonexistentTime : errors.closedAt === "invalidTime" ? dict.forms.invalidTime : errors.closedAt ? dict.journal.errorInvalidDate : undefined}
                  />
                  <div ref={datePanel} className="min-w-0 empty:hidden md:col-span-2" data-testid="trade-date-panel" />
                </div>
                <p className="text-xs text-mu">{t.editorCloseHint}</p>
                <div className="grid grid-cols-2 gap-3">
                  <NumberInput label={t.entryPriceLabel} value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} error={errors.entryPrice ? t.editorNumberError : undefined} />
                  <NumberInput label={t.exitPriceLabel} value={exitPrice} onChange={(e) => setExitPrice(e.target.value)} error={errors.exitPrice ? t.editorNumberError : undefined} />
                  <NumberInput label={t.stopLossLabel} value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} error={errors.stopLoss ? t.editorNumberError : undefined} />
                  <NumberInput label={t.takeProfitLabel} value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} error={errors.takeProfit ? t.editorNumberError : undefined} />
                </div>
              </FormSection>

              <FormSection
                title={t.sectionRisk}
                icon={<Gauge size={18} />}
                open={openSections.risk}
                onToggle={() => toggleSection("risk")}
                summary={filled(countFilled(riskAmount, size, fees))}
              >
                {preTrade && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
                      preTrade.worstStatus !== "ok" ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-line bg-s2/60 text-mu"
                    }`}
                  >
                    <span>
                      {dict.journal.propRules.preTrade.warning
                        .replace(
                          "{metric}",
                          preTrade.dailyLossPct >= preTrade.totalDrawdownPct
                            ? dict.journal.propRules.metrics.dailyLoss
                            : dict.journal.propRules.metrics.totalDrawdown
                        )
                        .replace("{percent}", preTrade.maxUsedPct.toFixed(0))}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                        preTrade.worstStatus === "reached"
                          ? "bg-purple-500/20 text-purple-300"
                          : preTrade.worstStatus === "close"
                          ? "bg-rose-500/20 text-rose-300"
                          : preTrade.worstStatus === "caution"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {dict.journal.propRules.status[preTrade.worstStatus]}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <NumberInput label={t.sizeLabel} value={size} onChange={(e) => setSize(e.target.value)} placeholder="1.0" error={errors.size ? t.editorNumberError : undefined} />
                  <NumberInput label={t.feesLabel} unit={currencyUnit} value={fees} onChange={(e) => setFees(e.target.value)} placeholder="5.0" error={errors.fees ? t.editorNumberError : undefined} />
                </div>
              </FormSection>

              <FormSection
                title={t.sectionContext}
                icon={<Compass size={18} />}
                open={openSections.context}
                onToggle={() => toggleSection("context")}
                summary={filled(countFilled(session, strategyId, Object.keys(ruleChecks)))}
              >
                <Select
                  label={t.sessionLabel}
                  value={session}
                  onChange={(v) => setSession(v === "none" ? "" : (v as TradeSession))}
                  placeholder="—"
                  options={[
                    { value: "none", label: "—" },
                    ...SESSIONS_CATALOG.map((s) => ({ value: s as string, label: dict.journal.sessions[s] })),
                  ]}
                />
                {activeStrategies.length === 0 ? (
                  <p className="rounded-md border border-line bg-s2/40 p-3 text-xs text-mu">{t.noActiveStrategiesHint}</p>
                ) : (
                  <Select
                    label={t.strategyLabel}
                    value={strategyId || "none"}
                    onChange={(v) => {
                      setStrategyId(v === "none" ? "" : v);
                      setRuleChecks({});
                    }}
                    options={[
                      { value: "none", label: t.noStrategySelected },
                      ...activeStrategies.map((s) => ({
                        value: s.id,
                        label: s.name || dict.journal.strategiesTab.defaultName,
                        description: `${s.rules.length} ${dict.journal.strategiesTab.rulesCountLabel}`,
                      })),
                    ]}
                  />
                )}
                {initialTrade?.strategyId && strategyId === initialTrade.strategyId && !canReviewScore(initialTrade, selectedStrategy) && <p className="text-xs text-mu" role="note">{dict.journal.polish.blocked}</p>}
                {selectedStrategy && (!initialTrade || strategyId !== initialTrade.strategyId || canReviewScore(initialTrade, selectedStrategy)) && selectedStrategy.rules.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-mu">{t.ruleChecklistTitle}</div>
                    <ul>
                      {selectedStrategy.rules.map((rule) => (
                        <li key={rule.id} className={tradesPresentation.ruleRow}>
                          <TradeRuleName rule={rule} dict={dict} />
                          <TradeRuleStatus
                            name={rule.text}
                            value={ruleChecks[rule.id] ?? null}
                            onChange={(v) => setRuleChecks((prev) => ({ ...prev, [rule.id]: v }))}
                            dict={dict}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </FormSection>

              <FormSection
                title={t.sectionPsychology}
                icon={<Brain size={18} />}
                open={openSections.psychology}
                onToggle={() => toggleSection("psychology")}
                summary={filled(countFilled(emotions, mistakes, entryReason))}
              >
                <ChipMultiSelect
                  label={dict.journal.emotionsHeader}
                  value={emotions}
                  onChange={setEmotions}
                  options={EMOTIONS_CATALOG.map((e) => ({ value: e, label: dict.journal.emotions[e] }))}
                />
                <ChipMultiSelect
                  label={t.mistakesLabel}
                  value={mistakes}
                  onChange={setMistakes}
                  tone="danger"
                  options={MISTAKES_CATALOG.map((m) => ({ value: m, label: dict.journal.mistakes[m] }))}
                />
                <Textarea
                  label={t.entryReasonLabel}
                  value={entryReason}
                  onChange={(e) => setEntryReason(e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder={dict.journal.entryReasonPlaceholder}
                />
              </FormSection>

              <FormSection
                title={t.sectionScreenshots}
                icon={<Camera size={18} />}
                open={openSections.screenshots}
                onToggle={() => toggleSection("screenshots")}
                summary={filled(attachmentIds.length)}
              >
                <AttachmentManager tradeId={activeTradeId} tradeOpenedAt={openedAt} expectedIds={initialTrade?.attachmentIds} onAttachmentsChanged={(ids) => setAttachmentIds(ids)} />
              </FormSection>

              <FormSection
                title={t.sectionExecution}
                icon={<StarIcon size={18} />}
                open={openSections.execution}
                onToggle={() => toggleSection("execution")}
                summary={filled(countFilled(executionRating, notes))}
              >
                <StarRating label={t.executionRatingLabel} value={executionRating} onChange={setExecutionRating} />
                <Textarea
                  label={t.notesLabel}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  placeholder={dict.journal.notesPlaceholder}
                />
              </FormSection>
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
