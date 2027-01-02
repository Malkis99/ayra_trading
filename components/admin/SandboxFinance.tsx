"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { useAdminResource } from "@/lib/admin/use-resource";

type Finance = {
  orders: Record<"pending" | "confirmed" | "ending" | "inactive", number>;
  transactions: Record<"total" | "paid" | "refunded" | "disputed" | "other" | "paidCents" | "refundCents", number>;
  changes: Record<"submitting" | "scheduled" | "uncertain" | "completed" | "rejected", number>;
  events: number;
  asOf: string;
};

export function SandboxFinance({ allowed, refresh }: { allowed: boolean; refresh: number }) {
  const { dict, lang } = useApp();
  const t = dict.admin.finance;
  const { data, error } = useAdminResource<Finance>("/api/admin/dashboard?section=finance", allowed, refresh);
  const currency = new Intl.NumberFormat(lang, { style: "currency", currency: "USD" });
  return <section className="card space-y-3">
    <h2 className="font-semibold">{t.title}</h2>
    <p className="text-sm text-mu">{t.hint}</p>
    {error ? <p role="alert">{dict.admin.unavailable}</p> : !data ? <p role="status">{dict.admin.loading}</p> : <>
      <p className="text-xs text-mu">{t.asOf} {new Date(data.asOf).toLocaleString(lang)}</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-line p-3"><p className="text-xs text-mu">{t.paidCents}</p><p className="break-all text-lg font-semibold">{currency.format(data.transactions.paidCents / 100)}</p></div>
        <div className="rounded-lg border border-line p-3"><p className="text-xs text-mu">{t.refundCents}</p><p className="break-all text-lg font-semibold">{currency.format(data.transactions.refundCents / 100)}</p></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line p-3"><h3 className="mb-2 font-medium">{t.orders}</h3><dl className="space-y-1 text-sm">{(["pending", "confirmed", "ending", "inactive"] as const).map(key => <div key={key} className="flex justify-between gap-2"><dt>{t[key]}</dt><dd className="tabular-nums">{data.orders[key]}</dd></div>)}</dl></div>
        <div className="rounded-lg border border-line p-3"><h3 className="mb-2 font-medium">{t.transactions}</h3><dl className="space-y-1 text-sm">{(["total", "paid", "refunded", "disputed", "other"] as const).map(key => <div key={key} className="flex justify-between gap-2"><dt>{t[key]}</dt><dd className="tabular-nums">{data.transactions[key]}</dd></div>)}</dl></div>
        <div className="rounded-lg border border-line p-3"><h3 className="mb-2 font-medium">{t.changes}</h3><dl className="space-y-1 text-sm">{(["submitting", "scheduled", "uncertain", "completed", "rejected"] as const).map(key => <div key={key} className="flex justify-between gap-2"><dt>{t[key]}</dt><dd className="tabular-nums">{data.changes[key]}</dd></div>)}</dl></div>
      </div>
      <p className="text-sm text-mu">{t.events} {data.events}</p>
    </>}
  </section>;
}
