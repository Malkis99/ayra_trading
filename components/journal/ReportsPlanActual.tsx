"use client";
import React, { useMemo, useState, useSyncExternalStore } from "react";
import { useOptionalAuth } from "@/lib/auth/auth-context";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import { journalEvidence } from "@/lib/journal/evidence-context";
import type { PlanFact } from "@/lib/journal/plan-facts";
import type { ReportFilters } from "@/lib/journal/reports";
import type { Dictionary } from "@/lib/i18n/types";
import { AppStorage } from "@/lib/storage";
import { timeZoneLabel } from "@/lib/timezones";
import type { RiskLimit } from "@/lib/journal/types";
import styles from "./Reports.module.css";

const subscribe = (fn: () => void) => spaceTabChannel.subscribe(fn);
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
  const [limit, setLimit] = useState(14);
  const number = (n: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);
  const riskParameter = (v: RiskLimit | undefined) => v && Number.isFinite(v.value) && v.value >= 0 && ["r", "percent"].includes(v.type)
    ? `${number(v.value)} ${v.type === "r" ? "R" : "%"}` : t.unknown;
  const label = (f: PlanFact<unknown>) => t[f.evidence];
  const fact = (key: string, title: string, f: PlanFact<unknown>, value: React.ReactNode) => <div data-testid={`evidence-${key}`}>
    <dt>{title}</dt><dd>{f.value === null ? t[f.evidence === "not_applicable" ? "not_applicable" : "unknown"] : value}</dd>
    <dd className={styles.muted}>{label(f)} · {t.coverage}: {f.coverage.assessed}/{f.coverage.total} {t.units[f.coverage.unit]}</dd>
  </div>;
  return <section className={styles.panel} data-testid="reports-plan-actual" data-state={demo ? "demo" : data.status} aria-label={t.title}>
    <h3>{t.title}</h3>
    {demo ? <p>{t.demo}</p> : <>
      <p className={styles.muted} role="status">{t[data.status]}</p>
      {data.selected && data.context && <>
        <p className={styles.muted}>{t.help}</p>
        <p className={styles.muted}>{data.context.from === "0001-01-01" ? dict.journal.reports2.all : data.context.from} — {data.context.to} · {timeZoneLabel(zone, lang, now)} · {t.asOf} {new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short", timeZone: zone }).format(now)}</p>
        {!data.daily.length ? <p>{t.empty}</p> : <div className={styles.evidenceDays}>
          {data.daily.slice(0, limit).map(({ date, parameters, facts: f, ownerFacts, accountFacts }) => <details className={styles.evidenceDay} key={date} data-testid={`evidence-day-${date}`}>
            <summary>{date} · {t.selected}: {f.trades.value ?? t.unknown}</summary>
            <dl className={styles.evidenceFacts}>
              {fact("opens", t.selected, f.trades, f.trades.value)}
              {fact("accounts", t.accounts, accountFacts.trades, accountFacts.trades.value)}
              <div data-testid="evidence-owner"><dt>{t.owner}</dt><dd>{ownerFacts?.trades.value ?? t.unknown}</dd></div>
              {fact("cap", t.cap, f.maxTrades, f.maxTrades.value)}
              <div data-testid="evidence-current"><dt>{t.accountComparison}</dt><dd>{data.owner && accountFacts.latestCountComparison.value ? t[accountFacts.latestCountComparison.value === "within" ? "within" : "exceeded"] : t.unknown}</dd></div>
              <div data-testid="evidence-owner-comparison"><dt>{t.ownerComparison}</dt><dd>{ownerFacts?.latestCountComparison.value ? t[ownerFacts.latestCountComparison.value === "within" ? "within" : "exceeded"] : t.unknown}</dd></div>
              <div><dt>{t.riskParameter}</dt><dd>{riskParameter(parameters?.maxRiskPerTrade)}</dd>{riskParameter(parameters?.maxRiskPerTrade) !== t.unknown && <dd className={styles.muted}>{t.self_reported}</dd>}</div>
              <div><dt>{t.lossParameter}</dt><dd>{riskParameter(parameters?.maxDailyLoss)}</dd>{riskParameter(parameters?.maxDailyLoss) !== t.unknown && <dd className={styles.muted}>{t.self_reported}</dd>}</div>
              {fact("timing", t.first, f.savedBeforeFirstTrade, f.savedBeforeFirstTrade.value ? t.yes : t.no)}
              {fact("sections", t.sections, f.sections, f.sections.value ? `${f.sections.value.bias} / ${f.sections.value.levels} / ${f.sections.value.events}` : null)}
              {fact("prep", t.prep, f.preparationConfirmed, f.preparationConfirmed.value ? t.yes : t.no)}
              {fact("checklist", t.checklist, f.checklist, f.checklist.value ? `${f.checklist.value.done}/${f.checklist.value.total}` : null)}
              {fact("review", t.review, f.reviewCompleted, t.yes)}
              {fact("fields", t.fields, f.reviewCompleteness, f.reviewCompleteness.value ? `${f.reviewCompleteness.coverage.assessed}/6` : null)}
              {fact("assessment", t.assessment, f.selfAssessment, f.selfAssessment.value ? t[f.selfAssessment.value] : null)}
              {fact("bias", t.bias, f.biasCoverage, f.biasCoverage.value ? `${f.biasCoverage.value.covered}/${f.biasCoverage.value.total}` : null)}
              {fact("rules", t.rules, f.ruleChecks, f.ruleChecks.value ? `${f.ruleChecks.value.passed}/${f.ruleChecks.value.assessed}` : null)}
              {fact("score", t.score, f.processScore, f.processScore.value === null ? null : number(f.processScore.value))}
              {fact("historical", t.historical, f.historicalLimitCompliance, null)}
              {fact("risk", t.risk, f.riskCompliance, null)}
            </dl>
            <p className={styles.muted}>{t.comparisonHelp}</p>
            <div className={styles.toolbar}>
              <a className="text-vi focus-visible:ring-2 rounded" href={`/journal?tab=plan&date=${date}`}>{t.plan}</a>
              <a className="text-vi focus-visible:ring-2 rounded" href="/journal?tab=trades">{t.trades}</a>
            </div>
            <details className={styles.muted}><summary>{t.sources}</summary>
              {Object.entries(f).map(([key, value]) => <p key={key}>{key}: {value.reason ?? "—"} · {value.sourceIds.map(id => `${id} @ ${value.sourceVersions[id]}`).join("; ") || "—"}</p>)}
              {ownerFacts && <p>{t.owner}: {ownerFacts.trades.sourceIds.map(id => `${id} @ ${ownerFacts.trades.sourceVersions[id]}`).join("; ") || "—"}</p>}
              <p>{t.accountComparison}: {accountFacts.latestCountComparison.reason} · {accountFacts.latestCountComparison.sourceIds.map(id => `${id} @ ${accountFacts.latestCountComparison.sourceVersions[id]}`).join("; ") || "—"}</p>
            </details>
          </details>)}
          {data.daily.length > limit && <button type="button" className="text-vi focus-visible:ring-2 rounded" onClick={() => setLimit(n => n + 14)}>{t.more}</button>}
        </div>}
        <details className={styles.muted}><summary>{t.methodology} {data.selected.methodology}</summary><p>{t.definition}</p></details>
      </>}
    </>}
  </section>;
}
