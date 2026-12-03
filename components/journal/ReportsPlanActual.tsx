"use client";
import React, { useMemo, useState, useSyncExternalStore } from "react";
import { Clock3, ListChecks, NotebookPen, ClipboardCheck, Lightbulb } from "lucide-react";
import { useOptionalAuth } from "@/lib/auth/auth-context";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import { journalEvidence } from "@/lib/journal/evidence-context";
import type { ReportFilters } from "@/lib/journal/reports";
import type { Dictionary } from "@/lib/i18n/types";
import { AppStorage } from "@/lib/storage";
import { formatString } from "@/lib/i18n";
import { PlanActualDetails } from "./PlanActualDetails";
import { ReportSelect, ReportEmpty } from "./ReportsUI";
import styles from "./Reports.module.css";

const subscribe = (fn: () => void) => spaceTabChannel.subscribe(fn);
function SummaryCard({ id, title, value, status, icon, tone = "unknown", progress }: {
  id: string; title: string; value: React.ReactNode; status: string; icon: React.ReactNode;
  tone?: "positive" | "negative" | "limited" | "unknown";
  progress?: { value: number; max: number; label: string };
}) {
  return <article className={styles.evidenceCard} data-testid={`evidence-summary-${id}`} data-tone={tone}>
    <h4>{icon}<span>{title}</span></h4>
    <strong>{value}</strong>
    <span className={styles.evidenceStatus}>{status}</span>
    {progress && progress.max > 0 && <div className={styles.evidenceBar} role="progressbar" aria-label={progress.label} aria-valuemin={0} aria-valuemax={progress.max} aria-valuenow={Math.min(progress.value, progress.max)} aria-valuetext={progress.label}>
      <span style={{ width: `${Math.min(100, Math.max(0, progress.value / progress.max * 100))}%` }} />
    </div>}
  </article>;
}
export function ReportsPlanActual({ filters, now, names, dict, lang, demo = false }: {
  filters: ReportFilters; now: Date; names: Record<string, string>; dict: Dictionary; lang: string; demo?: boolean;
}) {
  const journal = useJournal(), auth = useOptionalAuth(), game = useGame(), t = dict.journal.planActual;
  const owner = useSyncExternalStore(subscribe, () => AppStorage.getActiveSpaceId(), () => "guest");
  const generation = auth?.authGeneration ?? 0;
  const zone = owner.startsWith("account:") ? auth?.profile?.timezone ?? "" : game.gameState.profile?.timezone ?? "UTC";
  const source = journal.evidenceSourceScope;
  const data = useMemo(() => journalEvidence(journal.evidenceSnapshot ?? null, {
    owner, generation, ready: journal.ready,
    ownerReady: (!auth || (auth.isSpaceReady && !auth.isLoading && auth.activeSpaceId === owner)) && source?.owner === owner && source.generation === generation,
    profileReady: owner === "guest" ? game.isLoaded : auth?.profileStatus === "loaded" && `account:${auth.profile?.id}` === owner,
    cloudFlagKnown: journal.cloudFlagKnown, cloudActive: journal.cloudActive, cloudSettled: journal.cloudSettled,
    online: journal.online, cloudStatus: journal.cloudStatus,
  }, filters, zone, now.toISOString(), names), [journal, owner, generation, auth, source, game.isLoaded, filters, zone, now, names]);
  const [selectedDate, setSelectedDate] = useState("");
  const day = data.daily.find(d => d.date === selectedDate) ?? data.daily[0];
  const dateLabel = (value: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
  const f = day?.facts, all = day?.ownerFacts;
  const total = all?.trades.value, cap = f?.maxTrades.value;
  const complete = data.owner !== null;
  const comparison = all?.latestCountComparison.value;
  const timing = all?.savedBeforeFirstTrade;
  const prep = f?.preparationConfirmed.value === true;
  const checklist = f?.checklist.value;
  const reviewDone = f?.reviewCompleted.value === true;
  const fields = f?.reviewCompleteness.coverage.assessed ?? 0;
  // Presentation of recorded facts only: no new score, compliance formula or reward.
  const insights: string[] = [];
  if (complete && comparison === "exceeded" && total !== null && total !== undefined && cap !== null && cap !== undefined)
    insights.push(formatString(t.improveCap, { n: total, cap }));
  if (reviewDone && fields === 0) insights.push(t.improveEmptyReview);
  if (checklist && f?.checklist.coverage.assessed === checklist.total && checklist.done < checklist.total)
    insights.push(formatString(t.improveChecklist, { n: checklist.total - checklist.done }));
  if (complete && timing?.value === false) insights.push(t.improveTiming);
  if (complete && f?.exists.value === false) insights.push(t.improveNoPlan);
  const timingValue = !complete || timing?.value === null || !timing ? "—" : timing.value ? t.beforeTrading : t.afterTrading;
  const timingStatus = !complete ? t.insufficient : timing?.evidence === "not_applicable" ? t.noOpens : timing?.value === null ? t.insufficient : timing?.value ? t.yes : t.savedLater;
  const prepStatus = !prep ? t.notConfirmed : checklist ? formatString(t.checklistShort, { done: checklist.done, total: checklist.total }) : t.markedManually;
  const reviewStatus = !reviewDone ? t.notConfirmed : fields === 0 ? t.reviewEmpty : fields === 6 ? t.reviewFilled : t.reviewPartial;
  return <section className={`${styles.panel} ${styles.evidenceDashboard}`} data-testid="reports-plan-actual" data-state={demo ? "demo" : data.status} aria-label={t.title}>
    <header className={styles.evidenceHeader}>
      <div><h3>{t.title}</h3><p className={styles.muted}>{t.sourceCaption}</p></div>
      {!demo && day && <ReportSelect aria-label={t.day} value={day.date} onChange={e => setSelectedDate(e.target.value)}>
        {data.daily.map(d => <option key={d.date} value={d.date}>{dateLabel(d.date)}</option>)}
      </ReportSelect>}
    </header>
    {demo ? <p className={styles.muted}>{t.demo}</p> : !data.selected ? <p className={styles.muted} role="status">{t[data.status]}</p> : !day ?
      <ReportEmpty title={t.emptyTitle} description={t.empty} /> : f && <div data-testid={`evidence-day-${day.date}`}>
      {!complete && <p className={styles.muted} role="status">{t.incompleteShort}</p>}
      <div className={styles.evidenceCards}>
        <SummaryCard id="trades" title={t.tradesCard} value={<>{total ?? "—"}<small> / {cap ?? "—"}</small></>}
          status={!complete || !comparison ? t.insufficient : comparison === "within" ? t.inLimit : t.aboveLimit}
          tone={!complete || !comparison ? "unknown" : comparison === "within" ? "positive" : "negative"}
          progress={complete && total !== null && total !== undefined && cap !== null && cap !== undefined && cap > 0 ? { value: total, max: cap, label: `${t.tradesCard}: ${total} / ${cap}` } : undefined} icon={<ListChecks aria-hidden="true" />} />
        <SummaryCard id="timing" title={t.timingCard} value={timingValue} status={timingStatus} tone={!complete || timing?.value === null ? "unknown" : timing?.value ? "positive" : "limited"} icon={<Clock3 aria-hidden="true" />} />
        <SummaryCard id="prep" title={t.prepCard} value={prep ? t.prepared : checklist ? `${checklist.done} / ${checklist.total}` : "—"} status={prepStatus} tone={prep ? "positive" : checklist ? "limited" : "unknown"}
          progress={checklist && f.checklist.coverage.assessed === checklist.total ? { value: checklist.done, max: checklist.total, label: formatString(t.checklistShort, { done: checklist.done, total: checklist.total }) } : undefined} icon={<ClipboardCheck aria-hidden="true" />} />
        <SummaryCard id="review" title={t.reviewCard} value={reviewDone ? t.reviewDone : "—"} status={reviewStatus} tone={reviewDone ? fields === 6 ? "positive" : "limited" : "unknown"}
          progress={f.reviewCompleteness.value ? { value: fields, max: 6, label: formatString(t.fillLabel, { n: fields }) } : undefined} icon={<NotebookPen aria-hidden="true" />} />
      </div>
      <p className={styles.evidenceScope}>{t.currentOnly} · {formatString(t.scopeShort, { selected: f.trades.value ?? "—", all: total ?? "—" })}</p>
      <aside className={styles.evidenceImprove} aria-label={t.improve}>
        <h4><Lightbulb aria-hidden="true" />{t.improve}</h4>
        {insights.length ? <ul>{insights.slice(0, 2).map(text => <li key={text}>{text}</li>)}</ul> : <p>{t.improveNone}</p>}
      </aside>
      <PlanActualDetails key={day.date} day={day} data={data} dict={dict} lang={lang} now={now} />
    </div>}
  </section>;
}
