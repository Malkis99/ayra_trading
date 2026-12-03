"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString, getPlural } from "@/lib/i18n";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { directions, loc, topicById, topicHref } from "@/lib/academy/registry";
import { practiceHref } from "@/lib/academy/practice-catalog";
import { DirectionIcon, LevelBadge } from "./parts";

/** The Practice tab: every practice set, grouped by direction. No access limits, no scores kept. */
export function PracticeCatalog() {
  const { dict, lang } = useApp();
  const t = dict.academy.practice;
  const count = (n: number) => formatString(t.tasksCount, { count: n, tasks: getPlural(lang, n, t.tasksWord) });

  return (
    <div className="space-y-3" data-testid="academy-practice">
      <p className="max-w-prose text-sm text-mu">{t.catalogIntro}</p>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {directions.map((d) => {
          const sets = PRACTICE_CATALOG.map((c) => ({ ...c, topic: topicById(c.topic)! })).filter((c) => c.topic.direction === d.id);
          if (!sets.length) return null;
          return (
            <section key={d.id} className="card p-2 sm:p-3" aria-labelledby={`practice-${d.id}`}>
              <h2 id={`practice-${d.id}`} className="flex items-center gap-2 px-2 pb-1.5 font-serif text-[15px] font-semibold text-tx">
                <DirectionIcon id={d.id} size="sm" />{loc(d.title, lang)}
              </h2>
              <ul className="divide-y divide-line/60">
                {sets.map(({ topic, tasks }) => (
                  <li key={topic.id}>
                    <Link href={practiceHref(topicHref(topic))} data-testid="academy-practice-row"
                      aria-label={formatString(t.startLabel, { topic: loc(topic.title, lang) })}
                      className="group flex min-h-[48px] items-center gap-3 rounded-md px-2 py-2 hover:bg-s2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-tx group-hover:text-white">{loc(topic.title, lang)}</span>
                        <span className="block text-[11px] tabular-nums text-mu">{count(tasks)}</span>
                      </span>
                      <LevelBadge level={topic.level} />
                      <span className="hidden shrink-0 text-xs font-semibold text-vi sm:inline" aria-hidden="true">{t.start}</span>
                      <ChevronRight size={14} className="shrink-0 text-mu" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
