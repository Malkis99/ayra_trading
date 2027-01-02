"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/lib/context";
import type { PaidPlan, Plan } from "@/lib/billing/entitlement";
import type { ChangeQuote } from "@/lib/billing/plan-change";

type ChangeState = { enabled: boolean; canConfirm?: boolean; userId?: string; current?: PaidPlan | null; pending?: { target_plan: Plan; state: string; effective_at: string } | null };
const endpoint = "/api/billing/creem-test/change";

export function TestPlanChangePanel({ userId }: { userId: string }) {
  const { dict, lang } = useApp();
  const t = dict.plans.change;
  const [state, setState] = useState<ChangeState | null>(null);
  const [target, setTarget] = useState<Plan | null>(null);
  const [quote, setQuote] = useState<ChangeQuote | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState(null); setQuote(null); setTarget(null); setError(false);
    fetch(endpoint, { signal: controller.signal, cache: "no-store" }).then(async res => {
      if (!res.ok) throw Error("Unavailable");
      const result: ChangeState = await res.json();
      if (result.enabled && result.userId !== userId) throw Error("Account changed");
      if (!controller.signal.aborted) setState(result);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [userId, revision]);
  async function request(action: "preview" | "confirm") {
    if (!state?.current || !target || state.userId !== userId || busy) return;
    setBusy(true); setError(false);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ action, from: state.current, to: target, expectedDue: quote?.estimatedDue }) });
      if (!response.ok) throw Error("Unavailable");
      const result = await response.json();
      if (result.userId !== userId) throw Error("Account changed");
      if (action === "preview") setQuote(result.quote);
      else { setQuote(null); setTarget(null); setState({ enabled: true, ...result }); }
    } catch { setError(true); setQuote(null); }
    finally { setBusy(false); }
  }
  const current = state?.userId === userId ? state : null;
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  const money = (value: number) => new Intl.NumberFormat(locale,{style:"currency",currency:"USD"}).format(value/100);
  const date = (value: string) => new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(new Date(value));
  return <section className="card space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t.title}</h2><button className="btn min-h-11 text-xs" type="button" disabled={busy} onClick={() => setRevision(x=>x+1)}>{t.refresh}</button></header>
    {error && <p role="alert" className="text-sm text-mu">{t.unavailable}</p>}
    {!state && !error && <p role="status" className="text-sm text-mu">{dict.plans.checking}</p>}
    {state?.enabled === false && <p className="text-sm text-mu">{t.disabled}</p>}
    {current?.pending ? <p role="status" className="text-sm text-mu">{current.pending.target_plan} · {date(current.pending.effective_at)} · {current.pending.state === "uncertain" ? t.uncertain : t.pending}</p> :
      current?.current ? <>
        <p className="text-sm text-mu">{t.current} · <strong>{current.current}</strong></p>
        <label className="block text-sm">{t.choose}<select className="mt-1 block w-full rounded border border-line bg-s1 p-2" value={target ?? ""} disabled={busy} onChange={event=>{setTarget(event.target.value as Plan);setQuote(null);}}><option value="" disabled>{t.choose}</option>{(["Free","Pro","Elite"] as const).filter(plan=>plan!==current.current).map(plan=><option key={plan}>{plan}</option>)}</select></label>
        {quote ? <div className="space-y-2 rounded border border-line p-3">
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm"><dt>{t.estimate}</dt><dd>{money(quote.estimatedDue)}</dd><dt>{t.credit}</dt><dd>{money(quote.credit)}</dd><dt>{t.monthly}</dt><dd>{money(quote.newMonthlyPrice)}</dd><dt>{t.effective}</dt><dd>{date(quote.effectiveAt)}</dd></dl>
          <p className="text-xs text-mu">{t.note}</p>{!current.canConfirm && <p className="text-xs text-mu">{t.disabled}</p>}
          <div className="flex flex-wrap gap-2"><button className="btn min-h-11" type="button" disabled={busy || !current.canConfirm} onClick={()=>void request("confirm")}>{t.confirm}</button><button type="button" className="btn min-h-11" disabled={busy} onClick={()=>setQuote(null)}>{t.cancel}</button></div>
        </div> : <button type="button" className="btn min-h-11" disabled={busy || !target || error} onClick={()=>void request("preview")}>{t.preview}</button>}
      </> : current && <p className="text-sm text-mu">{t.noActive}</p>}
  </section>;
}
