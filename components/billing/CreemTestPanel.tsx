"use client";

import React, { useEffect, useRef, useState } from "react";
import { useApp } from "@/lib/context";
import type { PaidPlan } from "@/lib/billing/entitlement";
import { testPrices } from "@/lib/billing/test-catalog";

const plans = ["Pro", "Elite"] as const;
type Status = "not_started" | "pending" | "confirmed" | "ending" | "inactive" | "unavailable";

async function call(plan: PaidPlan, action: "checkout" | "status" | "portal", signal: AbortSignal) {
  const response = await fetch("/api/billing/creem-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, action }), cache: "no-store", signal });
  if (!response.ok) throw Error("Test payment unavailable");
  return response.json();
}

export function CreemTestPanel({ managementOnly = false }: { managementOnly?: boolean } = {}) {
  const { dict, lang } = useApp();
  const copy = dict.plans.creemTest;
  const [states, setStates] = useState<Record<PaidPlan, Status>>({ Pro: "not_started", Elite: "not_started" });
  const [checkouts, setCheckouts] = useState<Partial<Record<PaidPlan, boolean>>>({});
  const [portals, setPortals] = useState<Partial<Record<PaidPlan, boolean>>>({});
  const [dates, setDates] = useState<Partial<Record<PaidPlan, string | null>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(true);
  const operation = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    operation.current = controller;
    Promise.all(plans.map(async plan => {
      try { const result = await call(plan, "status", controller.signal); return { plan, status: result.status as Status, paidThrough: result.paidThrough as string | null, portal: result.portalAvailable === true, checkout: result.checkoutAvailable === true }; }
      catch { return { plan, status: "unavailable" as const, paidThrough: null, portal: false, checkout: false }; }
    })).then(results => {
      if (!controller.signal.aborted) { setStates(Object.fromEntries(results.map(item => [item.plan, item.status])) as Record<PaidPlan, Status>); setDates(Object.fromEntries(results.map(item => [item.plan, item.paidThrough]))); setPortals(Object.fromEntries(results.map(item => [item.plan, item.portal]))); setCheckouts(Object.fromEntries(results.map(item => [item.plan, item.checkout]))); setChecking(false); }
    });
    return () => { controller.abort(); operation.current?.abort(); };
  }, []);

  async function perform(plan: PaidPlan, action: "checkout" | "portal" | "status") {
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true); setError(false);
    try {
      const result = await call(plan, action, controller.signal);
      if (controller.signal.aborted) return;
      if (action === "status") {
        setStates(previous => ({ ...previous, [plan]: result.status }));
        setDates(previous => ({ ...previous, [plan]: result.paidThrough }));
        setPortals(previous => ({ ...previous, [plan]: result.portalAvailable === true }));
        setCheckouts(previous => ({ ...previous, [plan]: result.checkoutAvailable === true }));
      }
      else {
        const url = new URL(result.url);
        if (url.protocol !== "https:" || url.username || url.password || url.port || !["creem.io", "www.creem.io", "checkout.creem.io"].includes(url.hostname)) throw Error("Unexpected payment URL");
        window.location.assign(url.href);
      }
    } catch { if (!controller.signal.aborted) setError(true); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }

  return <section className="card space-y-4" aria-label={copy.title}>
    <h2 className="text-lg font-semibold text-tx">{copy.title}</h2>
    <p className="text-xs text-mu">{copy.description}</p>
    {plans.map(plan => <div key={plan} className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
      <span className="font-semibold text-tx">{plan} · ${ (testPrices[plan] / 100).toFixed(2) } / {copy.month}</span>
      <span className="text-xs text-mu" role="status">{checking ? copy.checking : copy[states[plan]]}</span>
      {dates[plan] && Number.isFinite(Date.parse(dates[plan]!)) && <span className="text-xs text-mu">{states[plan] === "confirmed" ? dict.plans.management.nextRenewal : dict.plans.management.accessUntil} {new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { dateStyle: "medium" }).format(new Date(dates[plan]!))}</span>}
      <div className="flex flex-wrap gap-2 ml-auto">
        {!managementOnly && (["not_started", "pending"].includes(states[plan]) || checkouts[plan]) && <button type="button" disabled={busy || checking} className="btn text-xs" onClick={() => void perform(plan, "checkout")}>{copy.checkout}</button>}
        {portals[plan] && <button type="button" disabled={busy || checking} className="btn text-xs" onClick={() => void perform(plan, "portal")}>{copy.portal}</button>}
        <button type="button" disabled={busy || checking} className="btn text-xs" onClick={() => void perform(plan, "status")}>{copy.refresh}</button>
      </div>
    </div>)}
    {error && <p role="alert" className="text-xs text-red-400">{copy.unavailable}</p>}
  </section>;
}
