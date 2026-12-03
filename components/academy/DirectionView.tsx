"use client";

import React, { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/context";
import { formatString, getPlural } from "@/lib/i18n";
import { cn } from "@/components/ui";
import { TOPIC_LEVELS } from "@/content/academy/types";
import { directionBySlugParam, directionHref, directions, levelCounts, loc, publishedCount, topicsOf, topicsOfSection, type TopicLevel } from "@/lib/academy/registry";
import { Breadcrumbs, DirectionIcon, StateLegend, TopicRow } from "./parts";

const asLevel = (v: string | null): TopicLevel | null => (TOPIC_LEVELS as readonly number[]).includes(Number(v)) ? (Number(v) as TopicLevel) : null;

/** The six directions as one compact row: moving between them never needs the Academy home. */
export function DirectionSwitcher({ current }: { current?: string }) {
  const { dict, lang } = useApp();
  const listRef = useRef<HTMLUListElement>(null);
  // on a phone the row scrolls: keep the current direction in view
  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>("[aria-current=page]");
    const row = listRef.current?.parentElement;
    if (active && row && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, active.offsetLeft - 16);
  }, [current]);
  return (
    <nav aria-label={dict.academy.directionFilter} className="-mx-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul ref={listRef} className="relative flex gap-1.5 px-1">
        {directions.map((d) => (
          <li key={d.id} className="shrink-0">
            <Link href={directionHref(d)} aria-current={d.id === current ? "page" : undefined}
              className={cn("inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi",
                d.id === current ? "border-vi bg-pri/40 text-tx" : "border-line text-mu hover:border-mu/60 hover:text-tx")}>
              {loc(d.title, lang)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function DirectionView({ slug }: { slug: string }) {
  return <Suspense><DirectionBody slug={slug} /></Suspense>;
}

function DirectionBody({ slug }: { slug: string }) {
  const { dict, lang } = useApp();
  const t = dict.academy;
  const params = useSearchParams();
  const level = asLevel(params.get("level"));
  const d = directionBySlugParam(slug)!;
  const all = topicsOf(d.id);
  const counts = levelCounts(all);
  const setLevel = (l: TopicLevel | null) => {
    const url = new URL(window.location.href);
    if (l) url.searchParams.set("level", String(l)); else url.searchParams.delete("level");
    window.history.replaceState(null, "", url.toString());
  };
  const word = (n: number) => formatString(t.topicsCount, { count: n, topics: getPlural(lang, n, t.topicsWord) });

  return (
    <div className="space-y-4" data-testid="academy-direction">
      <Breadcrumbs items={[{ href: "/academy", label: t.title }, { label: loc(d.title, lang) }]} />
      <DirectionSwitcher current={d.id} />
      <header className="flex items-center gap-3">
        <DirectionIcon id={d.id} />
        <div className="min-w-0">
          <h1 className="font-serif text-2xl font-bold leading-tight text-tx">{loc(d.title, lang)}</h1>
          <p className="text-xs text-mu">{loc(d.tagline, lang)} · <span className="whitespace-nowrap">{word(all.length)}</span>{publishedCount(all) > 0 && <> · <span className="whitespace-nowrap text-vi">{formatString(t.material.publishedCount, { count: publishedCount(all) })}</span></>}</p>
        </div>
      </header>

      <div role="group" aria-label={t.levelFilter} className="flex flex-wrap gap-1.5">
        {[null, ...TOPIC_LEVELS].map((l) => (
          <button key={l ?? "all"} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}
            className={cn("min-h-[36px] rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi",
              level === l ? "border-vi bg-pri/40 text-tx" : "border-line text-mu hover:border-mu/60 hover:text-tx")}>
            {l ? t.levels[l] : t.allLevels}
            <span className="ml-1.5 tabular-nums opacity-70">{l ? counts[l] : all.length}</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-2">
        {d.sections.map((s) => {
          const list = topicsOfSection(d.id, s.id).filter((x) => !level || x.level === level);
          if (!list.length) return null;
          return (
            <section key={s.id} aria-labelledby={`section-${s.id}`} className="card p-2 sm:p-3">
              <h2 id={`section-${s.id}`} className="flex items-baseline justify-between gap-2 px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-vi">
                {loc(s.title, lang)}<span className="font-semibold normal-case tracking-normal text-mu tabular-nums">{list.length}</span>
              </h2>
              <ul className="divide-y divide-line/60">{list.map((topic) => <TopicRow key={topic.id} topic={topic} />)}</ul>
            </section>
          );
        })}
      </div>
      <StateLegend />
    </div>
  );
}
