"use client";

import React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, ArrowRight, FlaskConical, Hourglass, PenLine } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString, getPlural } from "@/lib/i18n";
import { practiceCount, practiceHref } from "@/lib/academy/practice-catalog";
import { buttonClasses } from "@/components/ui";
import {
  BACKTEST_HREF, dependentsOf, directionHref, directionOf, loc, neighboursOf, prerequisitesOf, relatedOf, topicBySlugs, topicHref,
  topicsOfSection, type Material, type Topic,
} from "@/lib/academy/registry";
import { Breadcrumbs, LevelBadge, PlannedBadge, TopicRow } from "./parts";
import { MaterialMeta, MaterialView } from "./MaterialView";
import { StudyMark, TopicPracticeState, TopicStatusBadge } from "./ProgressParts";

const MinorPracticeNote = dynamic(() => import("./MinorPracticeNote"), { ssr: false });

function LinkGroup({ title, list, testId, showPlace = true }: { title: string; list: Topic[]; testId: string; showPlace?: boolean }) {
  if (!list.length) return null;
  return (
    <section className="card p-2 sm:p-3" data-testid={testId}>
      <h2 className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-mu">{title}</h2>
      <ul className="divide-y divide-line/60">{list.map((t) => <TopicRow key={t.id} topic={t} showPlace={showPlace} />)}</ul>
    </section>
  );
}

/** Reading on: the previous and next topic of the direction, and the way back to its list. */
function NextPrev({ topic }: { topic: Topic }) {
  const { dict, lang } = useApp();
  const t = dict.academy.material;
  const { prev, next } = neighboursOf(topic);
  const d = directionOf(topic.direction);
  const card = "flex min-h-[56px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-s1 px-3 py-2 hover:border-vi/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi";
  return (
    <nav aria-label={formatString(t.backToDirection, { direction: loc(d.title, lang) })} className="space-y-2" data-testid="academy-next-prev">
      <div className="flex flex-col gap-2 sm:flex-row">
        {prev && (
          <Link href={topicHref(prev)} className={card} rel="prev">
            <ArrowLeft size={16} className="shrink-0 text-mu" aria-hidden="true" />
            <span className="min-w-0"><span className="block text-[11px] text-mu">{t.prev}</span><span className="block truncate text-sm text-tx">{loc(prev.title, lang)}</span></span>
          </Link>
        )}
        {next && (
          <Link href={topicHref(next)} className={`${card} sm:justify-end sm:text-right`} rel="next">
            <span className="min-w-0"><span className="block text-[11px] text-mu">{t.next}</span><span className="block truncate text-sm text-tx">{loc(next.title, lang)}</span></span>
            <ArrowRight size={16} className="shrink-0 text-mu" aria-hidden="true" />
          </Link>
        )}
      </div>
      <Link href={directionHref(d)} className="inline-block text-xs font-semibold text-vi hover:underline">
        {formatString(t.backToDirection, { direction: loc(d.title, lang) })}
      </Link>
    </nav>
  );
}

export function TopicView({ directionSlug, topicSlug, material }: { directionSlug: string; topicSlug: string; material?: Material }) {
  const { dict, lang } = useApp();
  const t = dict.academy;
  const topic = topicBySlugs(directionSlug, topicSlug)!;
  const d = directionOf(topic.direction);
  const section = d.sections.find((s) => s.id === topic.section)!;
  const before = prerequisitesOf(topic);
  const after = dependentsOf(topic);
  const shown = new Set([topic.id, ...before.map((x) => x.id), ...after.map((x) => x.id)]);
  const related = relatedOf(topic).filter((x) => !shown.has(x.id));
  related.forEach((x) => shown.add(x.id));
  // the rest of the section, without repeating a topic already listed above
  const siblings = topicsOfSection(d.id, section.id).filter((x) => !shown.has(x.id));

  const links = (
    <div className="grid items-start gap-3 md:grid-cols-2">
      <LinkGroup title={t.prerequisites} list={before} testId="academy-prerequisites" />
      <LinkGroup title={t.opens} list={after} testId="academy-dependents" />
      <LinkGroup title={t.related} list={related} testId="academy-related" />
      <LinkGroup title={t.inSection} list={siblings} testId="academy-siblings" showPlace={false} />
    </div>
  );
  const extras = (
    <>
      {topic.minorPractice === "restricted" && <MinorPracticeNote />}
      {topic.tool === "backtest" && (
        <Link href={BACKTEST_HREF} className={buttonClasses("secondary", "md", "gap-2")}>
          <FlaskConical size={16} aria-hidden="true" />{t.backtestLink}
        </Link>
      )}
    </>
  );

  return (
    <div className="space-y-4" data-testid="academy-topic" data-topic-id={topic.id} data-state={material ? "published" : "planned"}>
      <Breadcrumbs items={[{ href: "/academy", label: t.title }, { href: directionHref(d), label: loc(d.title, lang) }, { label: loc(topic.title, lang) }]} />
      <header className={material ? "max-w-3xl space-y-2 lg:ml-[224px]" : "max-w-3xl space-y-2"}>
        <p className="text-[11px] font-bold uppercase tracking-wider text-vi">{loc(section.title, lang)}</p>
        <h1 className="font-serif text-2xl font-bold leading-tight text-tx sm:text-[28px]">{loc(topic.title, lang)}</h1>
        <div className="flex flex-wrap items-center gap-2"><LevelBadge level={topic.level} />{!material && <PlannedBadge />}{material && <TopicStatusBadge topicId={topic.id} />}</div>
        {material && <MaterialMeta material={material} />}
        {material && practiceCount(topic.id) > 0 && (
          <Link href={practiceHref(topicHref(topic))} className={buttonClasses("secondary", "sm", "gap-2")} data-testid="academy-practice-link">
            <PenLine size={14} aria-hidden="true" />{t.practice.topicLink}
            <span className="text-mu">· {formatString(t.practice.tasksCount, { count: practiceCount(topic.id), tasks: getPlural(lang, practiceCount(topic.id), t.practice.tasksWord) })}</span>
          </Link>
        )}
        {material && <TopicPracticeState topicId={topic.id} />}
        {topic.summary && <p className="max-w-prose text-sm text-mu">{loc(topic.summary, lang)}</p>}
      </header>

      {material ? (
        <MaterialView material={material} after={<div className="space-y-4 border-t border-line pt-4"><StudyMark topicId={topic.id} />{extras}{links}<NextPrev topic={topic} /></div>} />
      ) : (
        <div className="max-w-5xl space-y-4">
          <div className="space-y-3">
            <div className="flex gap-3 rounded-lg border border-dashed border-line p-4" role="status" data-testid="academy-planned">
              <Hourglass size={18} className="mt-0.5 shrink-0 text-vi" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-tx">{t.plannedTitle}</p>
                <p className="max-w-prose text-[13px] text-mu">{t.plannedText}</p>
              </div>
            </div>
            {extras}
          </div>
          {links}
          <NextPrev topic={topic} />
        </div>
      )}
    </div>
  );
}
