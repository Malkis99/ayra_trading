"use client";

import React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { FlaskConical, Hourglass } from "lucide-react";
import { useApp } from "@/lib/context";
import { buttonClasses } from "@/components/ui";
import {
  BACKTEST_HREF, dependentsOf, directionHref, directionOf, loc, prerequisitesOf, relatedOf, topicBySlugs, topicsOfSection, type Topic,
} from "@/lib/academy/registry";
import { Breadcrumbs, LevelBadge, PlannedBadge, TopicRow } from "./parts";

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

export function TopicView({ directionSlug, topicSlug }: { directionSlug: string; topicSlug: string }) {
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

  return (
    <div className="space-y-4" data-testid="academy-topic" data-topic-id={topic.id}>
      <Breadcrumbs items={[{ href: "/academy", label: t.title }, { href: directionHref(d), label: loc(d.title, lang) }, { label: loc(topic.title, lang) }]} />
      <div className="max-w-5xl space-y-4">
        <div className="space-y-3">
          <header className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-vi">{loc(section.title, lang)}</p>
            <h1 className="font-serif text-2xl font-bold leading-tight text-tx">{loc(topic.title, lang)}</h1>
            <div className="flex flex-wrap items-center gap-2"><LevelBadge level={topic.level} /><PlannedBadge /></div>
            {topic.summary && <p className="max-w-prose text-sm text-mu">{loc(topic.summary, lang)}</p>}
          </header>

          <div className="flex gap-3 rounded-lg border border-dashed border-line p-4" role="status" data-testid="academy-planned">
            <Hourglass size={18} className="mt-0.5 shrink-0 text-vi" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-tx">{t.plannedTitle}</p>
              <p className="max-w-prose text-[13px] text-mu">{t.plannedText}</p>
            </div>
          </div>

          {topic.minorPractice === "restricted" && <MinorPracticeNote />}

          {topic.tool === "backtest" && (
            <Link href={BACKTEST_HREF} className={buttonClasses("secondary", "md", "gap-2")}>
              <FlaskConical size={16} aria-hidden="true" />{t.backtestLink}
            </Link>
          )}
        </div>

        <div className="grid items-start gap-3 md:grid-cols-2">
          <LinkGroup title={t.prerequisites} list={before} testId="academy-prerequisites" />
          <LinkGroup title={t.opens} list={after} testId="academy-dependents" />
          <LinkGroup title={t.related} list={related} testId="academy-related" />
          <LinkGroup title={t.inSection} list={siblings} testId="academy-siblings" showPlace={false} />
        </div>
      </div>
    </div>
  );
}
