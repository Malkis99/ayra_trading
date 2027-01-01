"use client";
import React, { useState } from "react";
import { useApp } from "@/lib/context";
import { useAdminResource } from "@/lib/admin/use-resource";
import type { MigrationEntry, LiveState, SystemEntry, MigrationGroup } from "@/lib/admin/deployment-plan";
import type { PlanEntry, ProjectArea, ProjectStage } from "@/lib/admin/project-plan";

const button = "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-line px-3 text-sm hover:border-vi disabled:opacity-50";
const select = "min-h-[44px] rounded-lg border border-line bg-ink px-3 text-sm text-tx";
const groups = ["launch", "journal", "sync", "economy", "baseline"] as const;
const areas = ["launch", "trading", "sync", "economy", "universe", "academy", "community", "ai", "operations"] as const;
const stages = ["ready_review", "in_progress", "planned", "deferred"] as const;
type Readiness = { snapshotDate: string; checkedAt: string; environment: string; liveConfigured: boolean; migrations: (Omit<MigrationEntry,"probe"> & { live: LiveState })[]; systems: SystemEntry[] };
type ProjectPlan = { site: PlanEntry[]; corporate: { source: string; sourceUpdated: string; captured: string; remaining: { area: string; title: string; status: string; date: string }[]; deferred: { id: string; reason: string }[] }; siteSources: string[] };

export function DeploymentPanel({ allowed, refresh }: { allowed: boolean; refresh: number }) {
  const { dict, lang } = useApp(); const t = dict.adminPlanning;
  const [group, setGroup] = useState<MigrationGroup | "pending">("pending"); const [copied, setCopied] = useState(false);
  const { data, error } = useAdminResource<Readiness>("/api/admin/readiness", allowed, refresh);
  if (error) return <p role="alert" className="card text-sm text-mu">{dict.admin.unavailable}</p>;
  if (!data) return <p role="status" className="card text-sm text-mu">{dict.admin.loading}</p>;
  const rows = data.migrations.filter(item => group === "pending" ? item.group !== "baseline" : item.group === group);
  async function copy() {
    try {
      await navigator.clipboard.writeText(rows.filter(item => item.file && item.snapshot !== "history" && item.snapshot !== "baseline" && item.snapshot !== "deferred").map(item => item.file).join("\n")); setCopied(true);
    } catch { setCopied(false); }
  }
  const tone = (state: string) => ["history", "baseline", "present", "enabled", "configured"].includes(state) ? "text-emerald-400" : ["missing", "unavailable", "not_configured", "deferred"].includes(state) ? "text-amber-300" : "text-mu";
  return <div className="space-y-4">
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t.migrations}</h2><span className="text-xs text-mu">{t.environment} · {data.environment}</span></div>
      <p className="text-xs text-mu">{t.snapshot} {data.snapshotDate} · {t.checked} {new Date(data.checkedAt).toLocaleString(lang)}</p>
      <p className="text-xs text-mu">{t.migrationHint}</p>
      {!data.liveConfigured && <p className="text-xs text-amber-300">{t.liveUnavailable}</p>}
      <div className="flex flex-wrap items-end gap-2"><label className="space-y-1 text-xs text-mu flex-1 min-w-[160px]">{t.group}<select className={`${select} w-full`} value={group} onChange={event => { setGroup(event.target.value as MigrationGroup | "pending"); setCopied(false); }}><option value="pending">{t.pending}</option>{groups.map(id => <option key={id} value={id}>{t.groups[id]}</option>)}</select></label><button type="button" className={button} onClick={() => void copy()}>{copied ? t.copied : t.copyList}</button></div>
      <ul className="space-y-2">{rows.map(item => <li key={item.id} className="rounded-lg border border-line p-3 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-medium text-sm break-all">{item.id} · {item.title[lang]}</h3><span className={`text-xs ${tone(item.snapshot)}`}>{t.snapshotStates[item.snapshot]}</span></div>
        <div className="flex flex-wrap justify-between gap-2 text-xs"><span className="text-mu">{t.depends} · {item.depends}</span><span className={tone(item.live)}>{t.live} · {t.liveStates[item.live]}</span></div>
        <p className="text-xs text-mu">{item.gate[lang]}</p>
        {item.file && <a className="inline-flex min-h-[40px] items-center text-xs text-vi hover:underline break-all" href={`https://github.com/Malkis99/ayra_trading/blob/main/${item.file}`} target="_blank" rel="noopener noreferrer">{item.file.split("/").pop()}</a>}
      </li>)}</ul>
    </section>
    <section className="card space-y-3"><h2 className="font-semibold">{t.systems}</h2><p className="text-xs text-mu">{t.systemHint}</p><ul className="grid gap-2 sm:grid-cols-2">{data.systems.map(item => <li key={item.id} className="rounded-lg border border-line p-3 space-y-2"><div className="flex flex-wrap justify-between gap-2"><span className="text-sm font-medium">{item.title[lang]}</span><span className={`text-xs ${tone(item.state)}`}>{t.systemStates[item.state]}</span></div><p className="text-xs text-mu">{item.prerequisite[lang]}</p></li>)}</ul></section>
  </div>;
}

export function ProjectPlanPanel({ allowed, refresh }: { allowed: boolean; refresh: number }) {
  const { dict, lang } = useApp(); const t = dict.adminPlanning;
  const [source, setSource] = useState<"site" | "corporate">("site"); const [area, setArea] = useState<"all" | ProjectArea>("all"); const [stage, setStage] = useState<"all" | ProjectStage>("all"); const [corporateArea, setCorporateArea] = useState("all");
  const { data, error } = useAdminResource<ProjectPlan>("/api/admin/project-plan", allowed, refresh);
  if (error) return <p role="alert" className="card text-sm text-mu">{dict.admin.unavailable}</p>;
  if (!data) return <p role="status" className="card text-sm text-mu">{dict.admin.loading}</p>;
  const siteRows = data.site.filter(item => (area === "all" || item.area === area) && (stage === "all" || item.stage === stage));
  const corporateAreas = [...new Set(data.corporate.remaining.map(item => item.area))];
  const corporateRows = data.corporate.remaining.filter(item => corporateArea === "all" || item.area === corporateArea);
  return <section className="card space-y-3">
    <h2 className="font-semibold">{t.projectPlan}</h2><p className="text-xs text-mu">{t.planHint}</p>
    <div className="flex flex-wrap gap-2"><button type="button" className={`${button} aria-pressed:border-vi`} aria-pressed={source === "site"} onClick={() => setSource("site")}>{t.site} ({data.site.length})</button><button type="button" className={`${button} aria-pressed:border-vi`} aria-pressed={source === "corporate"} onClick={() => setSource("corporate")}>{t.corporate} ({data.corporate.remaining.length})</button></div>
    {source === "site" ? <>
      <div className="flex flex-wrap gap-2"><label className="space-y-1 flex-1 min-w-[140px] text-xs text-mu">{t.group}<select className={`${select} w-full`} value={area} onChange={event => setArea(event.target.value as ProjectArea | "all")}><option value="all">{dict.admin.all}</option>{areas.map(id => <option value={id} key={id}>{t.areas[id]}</option>)}</select></label><label className="space-y-1 flex-1 min-w-[140px] text-xs text-mu">{t.status}<select className={`${select} w-full`} value={stage} onChange={event => setStage(event.target.value as ProjectStage | "all")}><option value="all">{dict.admin.all}</option>{stages.map(id => <option key={id} value={id}>{t.stages[id]}</option>)}</select></label></div>
      <p className="text-xs text-mu">{t.showing} {siteRows.length} / {data.site.length}</p>
      <ul className="space-y-2">{siteRows.map(item => <li className="rounded-lg border border-line p-3 space-y-2" key={item.id}><div className="flex flex-wrap justify-between gap-2"><h3 className="font-medium text-sm">{item.title[lang]}</h3><span className="text-xs text-vi">{t.stages[item.stage]}</span></div><p className="text-xs text-mu">{item.id} · {t.areas[item.area]}</p><p className="text-sm text-mu">{item.remaining[lang]}</p></li>)}</ul>
      <p className="text-xs text-mu break-words">{t.sources} · {data.siteSources.join(" · ")}</p>
    </> : <>
      <p className="text-xs text-amber-300">{t.corporateSnapshot} {data.corporate.sourceUpdated} · {data.corporate.source}</p><p className="text-xs text-mu">{t.corporateHint}</p>
      <label className="block space-y-1 text-xs text-mu">{t.group}<select className={`${select} w-full`} value={corporateArea} onChange={event => setCorporateArea(event.target.value)}><option value="all">{dict.admin.all}</option>{corporateAreas.map(id => <option value={id} key={id}>{id}</option>)}</select></label>
      <p className="text-xs text-mu">{t.showing} {corporateRows.length} / {data.corporate.remaining.length}</p>
      <ul className="space-y-2">{corporateRows.map((item,index) => <li key={`${item.title}-${index}`} className="rounded-lg border border-line p-3"><div className="flex flex-wrap justify-between gap-2"><span className="text-sm font-medium">{item.title}</span><span className="text-xs text-vi">{item.status}</span></div><p className="text-xs text-mu">{item.area} · {item.date}</p></li>)}</ul>
      <h3 className="text-sm font-semibold">{t.deferredCards}</h3><ul className="space-y-1">{data.corporate.deferred.map(item => <li key={item.id} className="text-xs text-mu">{item.id} · {item.reason}</li>)}</ul>
    </>}
  </section>;
}
