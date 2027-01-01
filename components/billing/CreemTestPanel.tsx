"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/lib/context";
import type { PaidPlan } from "@/lib/billing/entitlement";
import { testPrices } from "@/lib/billing/test-catalog";

const plans = ["Pro", "Elite"] as const;
type Status = "not_started" | "pending" | "confirmed" | "ending" | "inactive" | "unavailable";

async function call(plan: PaidPlan, action: "checkout" | "status" | "portal") {
  const response = await fetch("/api/billing/creem-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, action }), cache: "no-store" });
  if (!response.ok) throw Error("Test payment unavailable");
  return response.json();
}

export function CreemTestPanel() {
  const { dict } = useApp();
  const copy = dict.plans.creemTest;
  const [states, setStates] = useState<Record<PaidPlan, Status>>({ Pro: "not_started", Elite: "not_started" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all(plans.map(async plan => {
      try { return [plan, (await call(plan, "status")).status as Status] as const; }
      catch { return [plan, "unavailable"] as const; }
    })).then(results => {
      if (active) { setStates(Object.fromEntries(results) as Record<PaidPlan, Status>); setChecking(false); }
    });
    return () => { active = false; };
  }, []);

  async function perform(plan: PaidPlan, action: "checkout" | "portal" | "status") {
    setBusy(true); setError(false);
    try {
      const result = await call(plan, action);
      if (action === "status") setStates(previous => ({ ...previous, [plan]: result.status }));
      else {
        const url = new URL(result.url);
        if (url.protocol !== "https:" || !["creem.io", "www.creem.io", "checkout.creem.io"].includes(url.hostname)) throw Error("Unexpected payment URL");
        window.location.assign(url.href);
      }
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <section className="card space-y-4" aria-label={copy.title}>
    <h2 className="text-lg font-semibold text-tx">{copy.title}</h2>
    <p className="text-xs text-mu">{copy.description}</p>
    {plans.map(plan => <div key={plan} className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
      <span className="font-semibold text-tx">{plan} · ${ (testPrices[plan] / 100).toFixed(2) } / {copy.month}</span>
      <span className="text-xs text-mu" role="status">{checking ? copy.checking : copy[states[plan]]}</span>
      <div className="flex flex-wrap gap-2 ml-auto">
        {!["confirmed", "ending", "inactive"].includes(states[plan]) && <button type="button" disabled={busy || checking} className="btn text-xs" onClick={() => void perform(plan, "checkout")}>{copy.checkout}</button>}
        {["confirmed", "ending", "inactive"].includes(states[plan]) && <button type="button" disabled={busy || checking} className="btn text-xs" onClick={() => void perform(plan, "portal")}>{copy.portal}</button>}
        <button type="button" disabled={busy || checking} className="btn text-xs" onClick={() => void perform(plan, "status")}>{copy.refresh}</button>
      </div>
    </div>)}
    {error && <p role="alert" className="text-xs text-red-400">{copy.unavailable}</p>}
  </section>;
}
