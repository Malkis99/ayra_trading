"use client";

import React from "react";
import { BarChart3 } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { EmptyState } from "@/components/ui";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { PUBLISHED_MATERIAL_VERSIONS } from "@/content/academy/published";
import { overview, percentOf, type Tally } from "@/lib/academy/progress";
import { directions, loc, topicById } from "@/lib/academy/registry";
import { useAcademyProgress } from "@/lib/academy/use-progress";
import { DirectionIcon } from "./parts";
import { DeviceNote, TopicProgressRow, ReadingNote, SupportNote } from "./ProgressParts";

const CATALOG = { materials: PUBLISHED_MATERIAL_VERSIONS, practice: PRACTICE_CATALOG };

function TallyCard({ title, tally, text, testId }: { title: string; tally: Tally; text: string; testId: string }) {
  const { dict } = useApp();
  const percent = percentOf(tally);
  return (
    <div className="card space-y-1.5 p-3" data-testid={testId} data-done={tally.done} data-total={tally.total}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-mu">{title}</p>
      <p className="flex items-baseline justify-between gap-2">
        <span className="text-[15px] font-semibold tabular-nums text-tx">{formatString(text, { done: tally.done, total: tally.total })}</span>
        {percent !== null && <span className="text-sm font-semibold tabular-nums text-vi">{formatString(dict.academy.progress.percent, { n: percent })}</span>}
      </p>
      <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={tally.total} aria-valuenow={tally.done}
        aria-valuetext={formatString(text, { done: tally.done, total: tally.total })} className="h-1.5 overflow-hidden rounded-full bg-s2">
        <div className="h-full rounded-full bg-vi" style={{ width: `${tally.total ? (tally.done / tally.total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

/** The Progress tab: what this device recorded for the active space, counted against the published materials and sets only. */
export function ProgressOverview({ toMap }: { toMap: React.ReactNode }) {
  const { dict, lang } = useApp();
  const t = dict.academy.progress;
  const { ready, snapshot } = useAcademyProgress();
  if (!ready || !snapshot) return <p className="text-sm text-mu" aria-busy="true" data-testid="academy-progress-loading">{t.loading}</p>;
  if (snapshot.support !== "ok") return <SupportNote snapshot={snapshot} card />;
  const { progress, status } = snapshot.reading;
  const o = overview(progress, CATALOG);
  const nothing = o.materials.done === 0 && o.practice.done === 0 && o.inProgress.length === 0
    && !Object.keys(CATALOG.materials).some((id) => progress.topics[id]);

  return (
    <div className="space-y-4" data-testid="academy-progress">
      {status === "future" && <p className="card p-3 text-sm text-mu" role="status">{t.errors.future}</p>}
      <ReadingNote snapshot={snapshot} />
      {snapshot.backups > 0 && <p className="text-xs text-mu" data-testid="academy-progress-backups">{formatString(t.backedUp, { n: snapshot.backups })}</p>}
      {nothing ? (
        <EmptyState icon={<BarChart3 size={18} />} title={dict.academy.progressEmptyTitle} description={dict.academy.progressEmptyText} action={toMap} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <TallyCard title={t.materials} tally={o.materials} text={t.materialsTally} testId="academy-progress-materials" />
            <TallyCard title={t.practice} tally={o.practice} text={t.practiceTally} testId="academy-progress-practice" />
            <div className="card space-y-1.5 p-3" data-testid="academy-progress-answers">
              <p className="text-[11px] font-bold uppercase tracking-wider text-mu">{t.answers}</p>
              <p className="text-[15px] font-semibold tabular-nums text-tx">
                {o.practice.done ? formatString(t.answersTally, { correct: o.answers.correct, wrong: o.answers.wrong }) : t.answersNone}
              </p>
            </div>
          </div>
          <p className="text-xs text-mu" data-testid="academy-progress-denominator">
            {formatString(t.denominator, { materials: o.materials.total, sets: o.practice.total })}
          </p>

          {o.inProgress.length > 0 && (
            <section className="card p-2 sm:p-3" aria-labelledby="academy-continue-title" data-testid="academy-progress-continue">
              <h2 id="academy-continue-title" className="px-2 pb-1 font-serif text-[15px] font-semibold text-tx">{t.continueTitle}</h2>
              <ul className="divide-y divide-line/60">
                {o.inProgress.map((id) => <TopicProgressRow key={id} topicId={id} entry={progress.topics[id]} showStatus={false} />)}
              </ul>
            </section>
          )}

          <section aria-labelledby="academy-by-direction" className="space-y-2">
            <h2 id="academy-by-direction" className="font-serif text-lg font-bold text-tx">{t.byDirection}</h2>
            <div className="grid items-start gap-3 lg:grid-cols-2">
              {directions.map((d) => {
                const inDirection = (id: string) => topicById(id)?.direction === d.id;
                const ids = Object.keys(CATALOG.materials).filter(inDirection);
                if (!ids.length) return null;
                const part = overview(progress, CATALOG, inDirection);
                return (
                  <section key={d.id} className="card p-2 sm:p-3" aria-labelledby={`progress-${d.id}`} data-testid="academy-progress-direction" data-direction={d.id}>
                    <h3 id={`progress-${d.id}`} className="flex items-center gap-2 px-2 font-serif text-[15px] font-semibold text-tx">
                      <DirectionIcon id={d.id} size="sm" />{loc(d.title, lang)}
                    </h3>
                    <p className="px-2 pb-1 pl-11 text-[11px] tabular-nums text-mu">
                      {formatString(t.directionTally, { m: part.materials.done, mt: part.materials.total, p: part.practice.done, pt: part.practice.total })}
                    </p>
                    <ul className="divide-y divide-line/60">{ids.map((id) => <TopicProgressRow key={id} topicId={id} entry={progress.topics[id]} />)}</ul>
                  </section>
                );
              })}
            </div>
          </section>
        </>
      )}
      <DeviceNote />
    </div>
  );
}
