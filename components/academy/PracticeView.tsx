"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString, getPlural } from "@/lib/i18n";
import type { Localized, PracticeSet } from "@/content/academy/types";
import { directionOf, loc, topicBySlugs, topicHref } from "@/lib/academy/registry";
import { useAcademyProgress } from "@/lib/academy/use-progress";
import { loadAcademyProgress } from "@/lib/storage/academy-progress";
import { Breadcrumbs, LevelBadge } from "./parts";
import { PracticeSession } from "./PracticeSession";

export function PracticeView({ directionSlug, topicSlug, set, sections }: { directionSlug: string; topicSlug: string; set: PracticeSet; sections: Record<string, Localized> }) {
  const { dict, lang } = useApp();
  const t = dict.academy.practice;
  const topic = topicBySlugs(directionSlug, topicSlug)!;
  const d = directionOf(topic.direction);
  const href = topicHref(topic);
  const tasks = formatString(t.tasksCount, { count: set.tasks.length, tasks: getPlural(lang, set.tasks.length, t.tasksWord) });
  const { ready, space, snapshot, update } = useAcademyProgress();
  // «load the saved state»: read the stored progress again, then start the session over from it
  const [round, setRound] = useState(0);
  const reload = () => void loadAcademyProgress(space).then(() => setRound((n) => n + 1));

  return (
    <div className="space-y-4" data-testid="academy-practice-page" data-topic-id={topic.id}>
      <Breadcrumbs items={[{ href: "/academy", label: dict.academy.title }, { href: "/academy?tab=practice", label: t.crumb }, { label: loc(topic.title, lang) }]} />
      <header className="max-w-3xl space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-vi">{loc(d.title, lang)}</p>
        <h1 className="font-serif text-2xl font-bold leading-tight text-tx sm:text-[28px]">{formatString(t.title, { topic: loc(topic.title, lang) })}</h1>
        <div className="flex flex-wrap items-center gap-2 text-xs text-mu">
          <LevelBadge level={topic.level} />
          <span>{formatString(t.meta, { tasks, version: set.version })}</span>
          <Link href={href} className="inline-flex items-center gap-1 font-semibold text-vi hover:underline"><BookOpen size={13} aria-hidden="true" />{t.backToMaterial}</Link>
        </div>
        <p className="max-w-prose text-sm text-mu">{t.intro}</p>
      </header>
      {/* the attempt belongs to one space: a sign-in, sign-out or another account starts this page over with that space's progress */}
      {ready && snapshot
        ? <PracticeSession key={`${space}:${snapshot.epoch}:${round}`} set={set} sections={sections} materialHref={href} store={{ snapshot, update, reload }} />
        : <p className="text-sm text-mu" aria-busy="true" data-testid="academy-practice-loading">{dict.academy.progress.loading}</p>}
    </div>
  );
}
