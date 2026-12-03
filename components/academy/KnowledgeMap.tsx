"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString, getPlural } from "@/lib/i18n";
import { cn, EmptyState } from "@/components/ui";
import { DIRECTION_IDS, TOPIC_LEVELS } from "@/content/academy/types";
import { directionHref, directions, loc, publishedCount, searchTopics, topicsOf, type DirectionId, type TopicLevel } from "@/lib/academy/registry";
import { DirectionIcon, StateLegend, TopicRow } from "./parts";

const asDirection = (v: string | null): DirectionId | null => (DIRECTION_IDS as readonly string[]).includes(v ?? "") ? (v as DirectionId) : null;
const asLevel = (v: string | null): TopicLevel | null => (TOPIC_LEVELS as readonly number[]).includes(Number(v)) ? (Number(v) as TopicLevel) : null;

/** Keeps the search and filters in the address (replaceState), so Back from a topic returns to the same list. */
function writeParams(patch: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(patch)) if (v) url.searchParams.set(k, v); else url.searchParams.delete(k);
  window.history.replaceState(null, "", url.toString());
}

export function KnowledgeMap() {
  const { dict, lang } = useApp();
  const t = dict.academy;
  const params = useSearchParams();
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const direction = asDirection(params.get("dir"));
  const level = asLevel(params.get("level"));
  const filtering = query.trim() !== "" || direction !== null || level !== null;
  const results = filtering ? searchTopics({ query, direction, level }) : [];
  const topicsWord = (n: number) => formatString(t.topicsCount, { count: n, topics: getPlural(lang, n, t.topicsWord) });

  const setSearch = (value: string) => { setQuery(value); writeParams({ q: value.trim() ? value : null }); };
  const reset = () => { setQuery(""); writeParams({ q: null, dir: null, level: null }); };

  return (
    <div className="space-y-3" data-testid="academy-knowledge">
      <div role="search" className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="academy-search" className="sr-only">{t.searchLabel}</label>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mu" />
          <input id="academy-search" type="search" value={query} onChange={(e) => setSearch(e.target.value)} placeholder={t.searchPlaceholder}
            autoComplete="off" spellCheck={false} className="input pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden" />
          {query && (
            <button type="button" onClick={() => setSearch("")} aria-label={t.clearSearch}
              className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-md text-mu hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        <label htmlFor="academy-direction" className="sr-only">{t.directionFilter}</label>
        <select id="academy-direction" value={direction ?? ""} onChange={(e) => writeParams({ dir: e.target.value || null })} className="input sm:w-56">
          <option value="">{t.allDirections}</option>
          {directions.map((d) => <option key={d.id} value={d.id}>{loc(d.title, lang)}</option>)}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label={t.levelFilter} className="flex flex-wrap gap-1.5">
          {[null, ...TOPIC_LEVELS].map((l) => (
            <button key={l ?? "all"} type="button" aria-pressed={level === l} onClick={() => writeParams({ level: l ? String(l) : null })}
              className={cn("min-h-[36px] rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi",
                level === l ? "border-vi bg-pri/40 text-tx" : "border-line text-mu hover:border-mu/60 hover:text-tx")}>
              {l ? t.levels[l] : t.allLevels}
            </button>
          ))}
        </div>
        {filtering && (
          <button type="button" onClick={reset} className="ml-auto min-h-[36px] rounded-md px-2 text-xs font-semibold text-vi hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
            {t.resetFilters}
          </button>
        )}
      </div>

      {filtering ? (
        <div className="card p-2 sm:p-3">
          <p className="px-2 pb-1 text-xs text-mu" aria-live="polite" data-testid="academy-found">{formatString(t.found, { count: results.length })}</p>
          {results.length ? (
            <ul className="divide-y divide-line/60">{results.map((topic) => <TopicRow key={topic.id} topic={topic} showPlace />)}</ul>
          ) : (
            <EmptyState className="m-2" title={t.noResults} description={t.noResultsHint} />
          )}
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="academy-directions">
          {directions.map((d) => (
            <li key={d.id} className="min-w-0">
              <Link href={directionHref(d)} className="flex h-full items-center gap-3 rounded-lg border border-line bg-s1 p-3 transition-colors hover:border-vi/50 hover:bg-s2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
                <DirectionIcon id={d.id} />
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-[15px] font-semibold leading-tight text-tx">{loc(d.title, lang)}</span>
                  <span className="block truncate text-xs text-mu">{loc(d.tagline, lang)}</span>
                </span>
                <span className="shrink-0 text-right text-xs tabular-nums text-mu">
                  <span className="block">{topicsWord(topicsOf(d.id).length)}</span>
                  {publishedCount(topicsOf(d.id)) > 0 && <span className="block text-vi">{formatString(t.material.publishedCount, { count: publishedCount(topicsOf(d.id)) })}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <StateLegend />
    </div>
  );
}
