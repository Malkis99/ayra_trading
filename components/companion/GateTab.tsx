"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Info, X } from "lucide-react";
import { Button, buttonClasses, Checkbox, Input, Segmented, Select, toLocalDateTime } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { formatString } from "@/lib/i18n";
import { saveTradeDraft } from "@/lib/storage/companion";
import { useJournal } from "@/lib/journal/context";
import { defaultAccountId } from "@/lib/journal/preferences";
import { getLocalDateString } from "@/lib/journal/stats";
import { riskEn, riskRu } from "@/lib/journal/risk/messages";
import { useRisk } from "@/lib/journal/risk/use-risk";
import type { RiskKind } from "@/lib/journal/risk/types";
import type { TradeDirection } from "@/lib/journal/types";
import { checkGate, gateGaps, manualRules, parseNumber, skipReason, type GateRow, type GateState } from "@/lib/companion/gate";
import type { CompanionMessages } from "@/lib/companion/messages";
import type { CompanionFacts } from "@/lib/companion/use-facts";

const ICONS: Record<GateState, React.ReactNode> = {
  ok: <Check size={15} className="text-success" aria-hidden="true" />, no: <X size={15} className="text-danger" aria-hidden="true" />,
  warn: <AlertTriangle size={15} className="text-vi" aria-hidden="true" />, info: <Info size={15} className="text-mu" aria-hidden="true" />,
};
const ORDER: GateState[] = ["no", "warn", "ok", "info"];

export function rowText(t: CompanionMessages, row: GateRow, lang: string): string {
  const params = { ...row.params };
  if (row.id === "session") params.session = t.sessions[String(params.session)] ?? "";
  if (row.id === "news" && row.params.past) return formatString(t.newsPast, params);
  if (row.key === "biasNone") return formatString(t.biasNone, params);
  const kinds = (lang === "ru" ? riskRu : riskEn).kinds;
  if (row.id === "system") {
    params.rule = String(row.params.name || kinds[row.params.kind as RiskKind]);
    if (row.state === "info") return formatString(t.unknown, params);
  }
  if (row.id === "rule" && !params.text) params.text = kinds[row.params.kind as RiskKind] ?? "";
  const text = formatString(t.rows[row.id][row.state === "ok" || row.state === "info" ? 0 : 1], params);
  return row.id === "prop" && row.params.open ? `${text} (${t.propOpen})` : text;
}

/** «Before the trade»: the person's own rules, side by side with what they are about to do. */
export function GateTab({ t, owner, facts, onClose, onResult }: { t: CompanionMessages; /** The space this form was filled for. */ owner: string; facts: CompanionFacts; onClose: () => void; onResult: (fits: boolean | null) => void }) {
  const { lang, setAddTradeModalOpen, showToast } = useApp();
  const { gameState, recordNoTrade } = useGame();
  const { accounts, trades, strategies, noTrades, preferences, lastSelectedAccountId, lastSelectedInstrument, getTradingPlan, saveNoTrade } = useJournal();
  const { row: risk } = useRisk();
  const g = t.gate;
  const active = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const [accountId, setAccountId] = useState(() => defaultAccountId(preferences, lastSelectedAccountId, active));
  const [strategyId, setStrategyId] = useState("");
  const [instrument, setInstrument] = useState(lastSelectedInstrument || "");
  const [direction, setDirection] = useState<TradeDirection>("long");
  const [form, setForm] = useState({ entry: "", stop: "", target: "", risk: "" });
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [calm, setCalm] = useState(false);
  const [touched, setTouched] = useState(false);
  const account = active.find((a) => a.id === accountId) ?? active[0];
  const strategy = strategies.find((s) => s.id === strategyId) ?? null;
  const day = getLocalDateString(new Date(facts.now), gameState.profile?.timezone);
  const plan = getTradingPlan(day);
  const manual = account ? manualRules(risk?.bundle ?? null, account.id, facts.now) : [];
  const conditions = [...(strategy?.rules ?? []).map((r) => ({ id: r.id, text: r.text })), ...manual.map((r) => ({ id: r.id, text: r.name || (lang === "ru" ? riskRu : riskEn).kinds[r.kind] }))];

  const rows = !account ? [] : checkGate(
    { account, strategy, instrument, direction, entry: parseNumber(form.entry), stop: parseNumber(form.stop), target: parseNumber(form.target), riskPercent: parseNumber(form.risk), ticks, calm },
    { now: facts.now, timezone: facts.zone, trades, tradesToday: trades.filter((x) => x.accountId === account.id && getLocalDateString(new Date(x.openedAt), gameState.profile?.timezone) === day).length, bundle: risk?.bundle ?? null, plan, sessions: facts.sessionIds, news: facts.nearNews, newsStatus: facts.newsStatus }
  );
  const gaps = gateGaps(rows);
  const fits = touched && gaps.length === 0;
  React.useEffect(() => { onResult(touched ? fits : null); }, [touched, fits, onResult]);
  React.useEffect(() => () => onResult(null), [onResult]);

  if (!account)
    return <div className="space-y-3"><p className="text-sm text-mu">{g.noAccount}</p><Link href="/journal?tab=accounts" onClick={onClose} className={buttonClasses("primary")}>{g.toAccounts}</Link></div>;

  const touch = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { setTouched(true); fn(...a); };
  const field = (key: keyof typeof form, label: string) => (
    <Input label={label} inputMode="decimal" autoComplete="off" value={form[key]} onChange={(e) => { setTouched(true); setForm({ ...form, [key]: e.target.value }); }} data-testid={`companion-gate-${key}`} />
  );
  const record = () => {
    const plain = (raw: string) => { const n = parseNumber(raw); return n === undefined ? "" : String(n); };
    const saved = saveTradeDraft(owner, {
      activeTradeId: `tr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`, accountId: account.id, instrument: instrument.trim().toUpperCase(), direction, openedAt: toLocalDateTime(new Date()), closedAt: "",
      pnlInput: "", rInput: "", rMode: "auto", riskPercentInput: plain(form.risk), entryPrice: plain(form.entry), exitPrice: "", stopLoss: plain(form.stop), takeProfit: plain(form.target), size: "", fees: "", riskAmount: "", session: "",
      emotions: [], entryReason: "", mistakes: [], executionRating: 0, notes: "", strategyId: strategy?.id ?? "", ruleChecks: Object.fromEntries((strategy?.rules ?? []).map((r) => [r.id, ticks[r.id] ? "passed" : "failed"])), attachmentIds: [],
    });
    // an empty form instead of what was typed would be a loss: the check stays open
    if (saved === "failed") return showToast(g.draftFailed);
    if (saved === "kept") showToast(g.draftKept);
    onClose();
    setAddTradeModalOpen(true);
  };
  const skip = () => {
    try {
      const note = gaps.map((r) => rowText(t, r, lang)).join("; ").slice(0, 500);
      const at = new Date().toISOString();
      const saved = saveNoTrade({ id: `nt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`, date: at, accountId: account.id, instrument: instrument.trim().toUpperCase() || null, reason: skipReason(rows), note: note || null, createdAt: at });
      // the same path and daily rule as «No trade» of the Journal: nothing extra for using the companion
      recordNoTrade(saved, noTrades);
      showToast(g.skipped);
      onClose();
    } catch {
      showToast(g.skipFailed);
    }
  };

  return (
    <div className="space-y-4" data-testid="companion-gate">
      <p className="text-xs text-mu">{g.intro}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {active.length > 1 && <Select label={g.account} value={account.id} onChange={touch(setAccountId)} options={active.map((a) => ({ value: a.id, label: a.name || g.mainAccount }))} />}
        {strategies.some((s) => !s.archivedAt) && <Select label={g.strategy} value={strategyId || "none"} onChange={touch((v: string) => { setStrategyId(v === "none" ? "" : v); setTicks({}); })} options={[{ value: "none", label: g.noStrategy }, ...strategies.filter((s) => !s.archivedAt).map((s) => ({ value: s.id, label: s.name || g.myStrategy }))]} />}
        <Input label={g.instrument} value={instrument} autoComplete="off" onChange={(e) => { setTouched(true); setInstrument(e.target.value); }} data-testid="companion-gate-instrument" />
        <Segmented<TradeDirection> label={g.direction} value={direction} onChange={touch(setDirection)} options={[{ value: "long", label: g.long, tone: "long" }, { value: "short", label: g.short, tone: "short" }]} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{field("entry", g.entry)}{field("stop", g.stop)}{field("target", g.target)}{field("risk", g.risk)}</div>
      <fieldset>
        <legend className="text-xs font-semibold text-tx">{g.conditions}</legend>
        {conditions.map((c) => <Checkbox key={c.id} label={c.text} checked={!!ticks[c.id]} onChange={touch((v: boolean) => setTicks((x) => ({ ...x, [c.id]: v })))} />)}
        <Checkbox label={g.calmTick} checked={calm} onChange={touch(setCalm)} />
      </fieldset>
      {touched && (
        <section aria-label={g.result} className={cn("space-y-3 rounded-xl border p-3", fits ? "border-success/40 bg-success/5" : "border-line bg-s2/40")} data-testid="companion-gate-result" data-fits={fits}>
          <p role="status" className="text-sm font-semibold text-tx">{fits ? g.fits : formatString(g.gaps, { n: gaps.length })}</p>
          <ul className="space-y-1.5">
            {[...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).map((r) => (
              <li key={r.key} className="flex items-start gap-2 text-xs text-tx" data-state={r.state}><span className="mt-0.5 shrink-0">{ICONS[r.state]}</span><span className="sr-only">{t.states[r.state]}: </span><span className="min-w-0 break-words">{rowText(t, r, lang)}</span></li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button variant={fits ? "primary" : "secondary"} onClick={record}>{g.record}</Button>
            <Button variant={fits ? "secondary" : "primary"} onClick={skip}>{g.skip}</Button>
          </div>
        </section>
      )}
    </div>
  );
}
