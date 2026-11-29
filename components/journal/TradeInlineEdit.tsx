"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import type { Dictionary } from "@/lib/i18n/types";
import { INSTRUMENT_AUTOCOMPLETE, SESSIONS_CATALOG, type Strategy, type Trade } from "@/lib/journal/types";
import { canReviewScore, ruleSummary, type QuickTradePatch } from "@/lib/journal/score-review";
import { Popover, useOutsideClose } from "@/components/ui/forms/popover";
import { Button, Input } from "@/components/ui";
import { X } from "lucide-react";
import { TradeRuleName, TradeRuleStatus } from "./TradeRuleStatus";
import styles from "./TradesPresentation.module.css";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";

type Kind = "instrument" | "session" | "rules" | "strategy";
type Props = {
  kind: Kind; trade: Trade; strategy?: Strategy; instruments: string[];
  children: React.ReactNode; dict: Dictionary; readOnly?: boolean;
  onSave?: (trade: Trade, patch: QuickTradePatch) => Promise<void>;
  onEdit?: (trade: Trade) => void;
};

/** One small portal panel. Existing trade writes and historical score guards are used by the parent. */
export function TradeInlineEdit({ kind, trade, strategy, instruments, children, dict, readOnly, onSave, onEdit }: Props) {
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<"saved" | "saveError" | null>(null);
  const scope = useRef(AppStorage.getActiveSpaceId());
  const id = useId();
  const text = dict.journal.polish;
  const label = kind === "instrument" ? dict.journal.tradesTab.colInstrument : kind === "strategy" ? dict.journal.strategyLabel : text.short[kind];
  const close = () => setOpen(false);
  useOutsideClose([anchor, panel], open, close);
  useEffect(() => spaceTabChannel.subscribe(() => { setOpen(false); setMessage(null); }), []);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("input,button")?.focus();
    const onFocus = (event: FocusEvent) => {
      if (!panel.current?.contains(event.target as Node) && !anchor.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [open]);
  const historical = Boolean(trade.strategyId && !canReviewScore(trade, strategy));
  const editable = !readOnly && Boolean(onSave) && (kind === "instrument" || !historical);
  const save = async (patch: QuickTradePatch) => {
    if (!editable || busy.current || scope.current !== AppStorage.getActiveSpaceId()) return;
    const expectedScope = scope.current;
    busy.current = true; setPending(true); setMessage(null);
    try { await onSave!(trade, patch); if (AppStorage.getActiveSpaceId() === expectedScope) setMessage("saved"); }
    catch { if (AppStorage.getActiveSpaceId() === expectedScope) setMessage("saveError"); }
    finally { busy.current = false; setPending(false); }
  };
  const options = kind === "instrument" ? Array.from(new Set([...instruments, ...INSTRUMENT_AUTOCOMPLETE])).map(value => ({ value, label: value })) : [
    { value: "", label: text.none }, ...SESSIONS_CATALOG.map(value => ({ value, label: dict.journal.sessions[value] })),
  ];
  return <span onClick={event => event.stopPropagation()} onKeyDown={event => {
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); setOpen(false); anchor.current?.focus(); }
  }}>
    <button ref={anchor} type="button" aria-label={`${label}: ${trade.instrument}`} aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="dialog"
      onClick={() => { scope.current = AppStorage.getActiveSpaceId(); setOpen(value => !value); setQuery(""); setMessage(null); }}
      className="inline-flex max-w-full items-center rounded px-1 py-0.5 text-left hover:bg-vi/15 hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
      <span className="truncate">{children}</span>
    </button>
    <Popover anchor={anchor} panelRef={panel} open={open} role="dialog" id={id} aria-label={`${text.quickEdit}: ${label}`} minWidth={kind === "rules" ? 300 : 240} preferredHeight={380} className={styles.panel}>
      <div className={styles.panelHeader}>
        <strong>{label}</strong><small className="text-mu">{trade.instrument}</small>{kind === "rules" && <small className="rounded bg-vi/10 px-1.5 py-0.5 tabular-nums text-vi">{ruleSummary(trade, strategy)}</small>}<button type="button" aria-label={text.close} onClick={() => { close(); anchor.current?.focus(); }} className="text-mu hover:bg-s2 focus-visible:ring-2 focus-visible:ring-vi"><X size={14} aria-hidden="true" /></button>
      </div>
      <div className={styles.panelBody}>
        {(kind === "instrument" || kind === "session") && <>
          <Input label={dict.forms.searchPlaceholder} value={query} onChange={event => setQuery(event.target.value)} />
          <div className="space-y-0.5">{options.filter(option => option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(option => <button key={option.value} type="button" disabled={!editable || pending} aria-pressed={(kind === "instrument" ? trade.instrument : trade.session ?? "") === option.value}
            className={`${styles.option} text-tx focus-visible:ring-2 focus-visible:ring-vi disabled:opacity-50`}
            onClick={() => { void save(kind === "instrument" ? { instrument: option.value } : { session: option.value as Trade["session"] || undefined }); }}>{option.label}</button>)}</div>
        </>}
        {kind === "rules" && (strategy && canReviewScore(trade, strategy) ? <div>{strategy.rules.map(rule => <div key={rule.id} className={styles.ruleRow}>
          <TradeRuleName rule={rule} dict={dict} />
          <TradeRuleStatus name={rule.text} disabled={!editable || pending} value={trade.ruleChecks?.[rule.id] ?? null} onChange={value => { void save({ ruleChecks: { ...trade.ruleChecks, [rule.id]: value } }); }} dict={dict} />
        </div>)}</div> : <><p className="whitespace-normal text-xs text-mu">{text.blocked}</p>{Object.entries(trade.ruleChecks ?? {}).map(([key, value]) => <p key={key} className="whitespace-normal break-words text-xs text-mu">{key}: {value === "passed" ? dict.journal.addTradeModal.rulePassed : value === "failed" ? dict.journal.addTradeModal.ruleFailed : dict.journal.addTradeModal.ruleNA}</p>)}</>)}
        {kind === "strategy" && <p className="whitespace-normal text-xs text-mu">{text.strategyHint}</p>}
        {pending && <p role="status" className="text-xs text-mu">{text.saving}</p>}
        {!pending && message && <p role={message === "saveError" ? "alert" : "status"} className="whitespace-normal text-xs text-tx">{text[message]}</p>}
        {!readOnly && onEdit && <div className={styles.panelFooter}><Button variant="ghost" size="sm" onClick={() => { close(); onEdit(trade); }}>{text.editor}</Button></div>}
      </div>
    </Popover>
  </span>;
}
