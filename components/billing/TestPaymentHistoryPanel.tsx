"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/lib/context";
import type { TestPaymentHistory } from "@/lib/billing/test-history";

export function TestPaymentHistoryPanel({ userId }: { userId: string }) {
  const { dict, lang } = useApp();
  const copy = dict.plans.management;
  const [history, setHistory] = useState<TestPaymentHistory | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setHistory(null);
    setError(false);
    async function load() {
      try {
        const response = await fetch("/api/billing/creem-test/history", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error("History unavailable");
        const data: TestPaymentHistory = await response.json();
        if (data.userId !== userId || !Array.isArray(data.items)) throw Error("Account changed");
        if (!controller.signal.aborted) setHistory(data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [userId, revision]);
  const current = history?.userId === userId ? history : null;
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  const money = (minor: number) => new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(minor / 100);
  const date = (value: string) => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value)) : "—";
  return <section className="card space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold text-tx">{copy.history}</h2>
      <button type="button" className="btn min-h-11 text-xs" disabled={!current && !error} onClick={() => setRevision(value => value + 1)}>{copy.refresh}</button>
    </header>
    {error ? <p role="alert" className="text-sm text-mu">{copy.historyError}</p>
      : !current ? <p role="status" className="text-sm text-mu">{dict.plans.checking}</p>
      : !current.available ? <p className="text-sm text-mu">{copy.historyUnavailable}</p>
      : !current.items.length ? <p className="text-sm text-mu">{copy.historyEmpty}</p>
      : <ul className="space-y-2">{current.items.map(item => {
        const state = ["chargeback", "chargedBack", "disputed"].includes(item.status) ? copy.disputed : item.refundedAmount > 0 || item.status === "refunded" ? copy.refunded : item.status === "paid" ? copy.paid : copy.other;
        return <li key={item.id} className="rounded-xl border border-line bg-s1/60 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><strong>{item.plan ?? copy.unknownPlan}</strong><span className="text-xs text-mu">{state}</span></div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs md:grid-cols-4">
            <div><dt className="text-mu">{copy.amount}</dt><dd className="tabular-nums">{money(item.amountPaid)}</dd></div>
            <div><dt className="text-mu">{copy.refund}</dt><dd className="tabular-nums">{money(item.refundedAmount)}</dd></div>
            <div><dt className="text-mu">{copy.period}</dt><dd>{date(item.periodEnd)}</dd></div>
            <div><dt className="text-mu">{copy.observed}</dt><dd>{date(item.observedAt)}</dd></div>
          </dl>
        </li>;
      })}</ul>}
    {current?.hasMore && <p className="text-xs text-mu">{copy.historyMore}</p>}
  </section>;
}
