"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAdminAccess } from "@/lib/admin/use-access";
import { useApp } from "@/lib/context";

const button = "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-line px-3 text-sm text-tx hover:border-vi disabled:opacity-50";
const field = "min-h-[44px] w-full rounded-lg border border-line bg-ink/60 px-3 text-sm text-tx";
const tabs = ["overview", "accounts", "subscriptions", "audit", "system"] as const;
type Section = typeof tabs[number];
type Overview = { metrics: Record<string, number>; system: { catalogDatabase: boolean; administration: boolean; creemTest: boolean; releasedFeatures: number; totalFeatures: number } };
type Account = { id: string; email: string | null; verified: boolean; created_at: string | null; plan: "Free" | "Pro" | "Elite"; subscribed_plan?: "Pro" | "Elite" | null; billing_status: string | null; paid_through: string | null };
type Audit = { id: number; action: "import" | "publish" | "retire"; content_id: string; revision: number; happened_at: string };

function useDashboard<T>(path: string, allowed: boolean, refresh: number) {
  const [data, setData] = useState<{ path: string; value: T } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setData(null); setError(false);
    if (!allowed) return;
    const controller = new AbortController();
    fetch(`/api/admin/dashboard?${path}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error("Unavailable");
      const value = await response.json(); if (!controller.signal.aborted) setData({ path, value });
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [path, allowed, refresh]);
  return { data: allowed && data?.path === path ? data.value : null, error };
}

function AccountDirectory({ paid, allowed, refresh }: { paid: boolean; allowed: boolean; refresh: number }) {
  const { dict, lang } = useApp(); const t = dict.admin;
  const [query, setQuery] = useState(""); const [search, setSearch] = useState("");
  const [plan, setPlan] = useState("all"); const [offset, setOffset] = useState(0);
  const { data, error } = useDashboard<{ rows: Account[]; hasMore: boolean }>(`section=accounts&billingOnly=${paid ? "1" : "0"}&q=${encodeURIComponent(search)}${plan === "all" ? "" : `&plan=${plan}`}&offset=${offset}`, allowed, refresh);
  return <section className="card space-y-3">
    <h2 className="font-semibold">{paid ? t.subscriptions : t.accounts}</h2>
    {paid && <p className="text-xs text-mu">{t.billingHint}</p>}
    <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_auto]" onSubmit={event => { event.preventDefault(); setSearch(query.trim()); setOffset(0); }}>
      <label className="space-y-1 text-xs text-mu">{t.search}<input className={field} value={query} maxLength={200} onChange={event => setQuery(event.target.value)} /></label>
      <label className="space-y-1 text-xs text-mu">{t.plan}<select value={plan} className={field} onChange={event => { setPlan(event.target.value); setOffset(0); }}>
        <option value="all">{t.all}</option>{!paid && <option>Free</option>}<option>Pro</option><option>Elite</option>
      </select></label><button className={`${button} self-end`} type="submit">{t.find}</button>
    </form>
    {error ? <p role="alert" className="text-sm text-mu">{t.unavailable}</p> : !data ? <p className="text-sm text-mu" role="status">{t.loading}</p> : data.rows.length === 0 ? <p className="text-sm text-mu">{t.empty}</p> :
      <ul className="space-y-2">{data.rows.map(account => <li className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[minmax(0,1fr)_100px_150px]" key={account.id}>
        <div className="min-w-0"><p className="break-all text-sm font-medium">{account.email ?? t.noEmail}</p><p className="text-xs text-mu">{account.verified ? t.verified : t.unverified}</p></div>
        <span className="text-sm font-semibold text-vi">{paid && account.subscribed_plan && account.subscribed_plan !== account.plan ? `${account.subscribed_plan} → ${account.plan}` : account.plan}</span><div className="text-xs text-mu"><p>{account.billing_status ? t.billingStates[account.billing_status as keyof typeof t.billingStates] ?? t.unknown : t.noSubscription}</p>{account.paid_through && <p>{new Date(account.paid_through).toLocaleDateString(lang)}</p>}</div>
      </li>)}</ul>}
    <div className="flex flex-wrap gap-2"><button className={button} disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>{t.previous}</button><button className={button} disabled={!data?.hasMore} onClick={() => setOffset(offset + 50)}>{t.next}</button></div>
  </section>;
}

export default function AdminDashboard() {
  const access = useAdminAccess(); const { dict, lang } = useApp(); const t = dict.admin;
  const [tab, setTab] = useState<Section>("overview"); const [refresh, setRefresh] = useState(0); const [auditBefore, setAuditBefore] = useState<number | null>(null);
  const overview = useDashboard<Overview>("section=overview", access.allowed && (tab === "overview" || tab === "system"), refresh);
  const audit = useDashboard<{ rows: Audit[]; hasMore: boolean }>(`section=audit${auditBefore ? `&before=${auditBefore}` : ""}`, access.allowed && tab === "audit", refresh);
  if (!access.allowed) return <section className="card mx-auto max-w-xl"><h1 className="text-lg font-semibold">{t.title}</h1><p className="text-sm text-mu">{access.loading ? t.loading : t.forbidden}</p></section>;
  const metrics = overview.data?.metrics; const system = overview.data?.system;
  return <div className="mx-auto max-w-6xl space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{t.title}</h1><button className={button} onClick={() => setRefresh(value => value + 1)}>{t.refresh}</button></header>
    <nav className="flex flex-wrap gap-2" aria-label={t.title}>
      {tabs.map(id => <button key={id} type="button" aria-pressed={tab === id} className={`${button} ${tab === id ? "border-vi bg-vi/10" : ""}`} onClick={() => { setTab(id); setAuditBefore(null); }}>{t[id]}</button>)}
      <Link href="/admin/universe" className={button}>{t.content}</Link>
    </nav>
    {(tab === "overview" || tab === "system") && (overview.error ? <p className="card text-sm text-mu" role="alert">{t.unavailable}</p> : !overview.data ? <p className="card text-sm text-mu" role="status">{t.loading}</p> : null)}
    {tab === "overview" && metrics && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {(["accounts", "verifiedAccounts", "pro", "elite", "ending", "pastDue", "revisions", "published", "auditEvents"] as const).map(key => <div className="card min-w-0 space-y-1" key={key}><p className="text-xs text-mu">{t.metrics[key]}</p><p className="text-2xl font-semibold tabular-nums">{metrics[key] ?? 0}</p></div>)}
    </div>}
    {tab === "overview" && <div className="grid gap-3 sm:grid-cols-2"><Link href="/admin/universe" className="card block hover:border-vi"><h2 className="font-semibold">{t.content}</h2><p className="mt-1 text-sm text-mu">{t.contentHint}</p></Link><button onClick={() => setTab("subscriptions")} className="card text-left hover:border-vi"><h2 className="font-semibold">{t.subscriptions}</h2><p className="mt-1 text-sm text-mu">{t.billingHint}</p></button></div>}
    {tab === "accounts" && <AccountDirectory key="accounts" paid={false} allowed={access.allowed} refresh={refresh} />}
    {tab === "subscriptions" && <AccountDirectory key="subscriptions" paid allowed={access.allowed} refresh={refresh} />}
    {tab === "audit" && <section className="card space-y-2"><h2 className="font-semibold">{t.audit}</h2>{audit.error ? <p role="alert">{t.unavailable}</p> : !audit.data ? <p role="status">{t.loading}</p> : !audit.data.rows.length ? <p>{t.empty}</p> : <ul className="space-y-2">{audit.data.rows.map(event => <li key={event.id} className="rounded-lg border border-line p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span>{t.auditActions[event.action]}</span><time className="text-xs text-mu">{new Date(event.happened_at).toLocaleString(lang)}</time></div><p className="break-all text-xs text-mu">{event.content_id} · {dict.universeAdmin.revision} {event.revision}</p></li>)}</ul>}
      <div className="flex gap-2"><button className={button} disabled={!auditBefore} onClick={() => setAuditBefore(null)}>{t.first}</button><button className={button} disabled={!audit.data?.hasMore} onClick={() => setAuditBefore(audit.data!.rows[audit.data!.rows.length - 1].id)}>{t.next}</button></div></section>}
    {tab === "system" && system && <section className="card space-y-3"><h2 className="font-semibold">{t.system}</h2>{(["catalogDatabase", "administration", "creemTest"] as const).map(key => <div key={key} className="flex justify-between gap-2 border-b border-line pb-2 text-sm"><span>{t.systemLabels[key]}</span><span className="text-mu">{system[key] ? t.enabled : t.disabled}</span></div>)}<div className="flex justify-between text-sm"><span>{t.systemLabels.features}</span><span>{system.releasedFeatures}/{system.totalFeatures}</span></div><Link href="/settings" className={button}>{dict.nav.settings}</Link></section>}
  </div>;
}
