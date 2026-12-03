"use client";

import React from "react";
import Link from "next/link";
import { Brain, CandlestickChart, ChevronRight, Compass, Hourglass, Landmark, ListChecks, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/context";
import { cn } from "@/components/ui";
import { directionOf, loc, topicHref, type DirectionId, type Topic, type TopicLevel } from "@/lib/academy/registry";

const ICONS: Record<DirectionId, typeof Brain> = {
  basics: Compass,
  technical: CandlestickChart,
  fundamental: Landmark,
  psychology: Brain,
  risk: ShieldCheck,
  discipline: ListChecks,
};

export function DirectionIcon({ id, size = "md" }: { id: DirectionId; size?: "sm" | "md" }) {
  const Icon = ICONS[id];
  return (
    <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-lg border border-vi/25 bg-pri/25 text-vi", size === "md" ? "h-9 w-9" : "h-7 w-7")}>
      <Icon size={size === "md" ? 18 : 15} />
    </span>
  );
}

const LEVEL_TONE: Record<TopicLevel, string> = {
  1: "text-success bg-success/10",
  2: "text-vi bg-vi/10",
  3: "text-tx bg-tx/10",
};

export function LevelBadge({ level }: { level: TopicLevel }) {
  const { dict } = useApp();
  return <span className={cn("inline-flex rounded px-1.5 py-px text-[11px] font-semibold", LEVEL_TONE[level])}>{dict.academy.levels[level]}</span>;
}

/** The honest state of every topic in AC-1: on the map, material not published. */
export function PlannedBadge() {
  const { dict } = useApp();
  return <span className="inline-flex whitespace-nowrap rounded-full border border-dashed border-line px-2 py-px text-[11px] text-mu">{dict.academy.planned}</span>;
}

/** One topic in a list: title, level, its state; optionally where it lives. */
export function TopicRow({ topic, showPlace = false }: { topic: Topic; showPlace?: boolean }) {
  const { dict, lang } = useApp();
  const d = directionOf(topic.direction);
  const section = d.sections.find((s) => s.id === topic.section)!;
  return (
    <li>
      <Link href={topicHref(topic)} data-testid="academy-topic-row"
        className="group flex min-h-[44px] items-center gap-3 rounded-md px-2 py-2 hover:bg-s2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-tx group-hover:text-white">{loc(topic.title, lang)}</span>
          {showPlace && <span className="block truncate text-[11px] text-mu">{loc(d.title, lang)} · {loc(section.title, lang)}</span>}
        </span>
        <LevelBadge level={topic.level} />
        {/* every topic of AC-1 is planned: a quiet mark in lists, the full notice on the topic page */}
        <span className="shrink-0 text-mu" title={dict.academy.planned}><Hourglass size={13} aria-hidden="true" /><span className="sr-only">{dict.academy.planned}</span></span>
        <ChevronRight size={14} className="shrink-0 text-mu" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function Breadcrumbs({ items }: { items: { href?: string; label: string }[] }) {
  const { dict } = useApp();
  return (
    <nav aria-label={dict.academy.breadcrumbLabel} className="text-xs text-mu">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={12} aria-hidden="true" />}
            {item.href ? <Link href={item.href} className="hover:text-tx hover:underline">{item.label}</Link> : <span aria-current="page" className="text-tx">{item.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
