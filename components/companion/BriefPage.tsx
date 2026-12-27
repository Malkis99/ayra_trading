"use client";

import React from "react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { formatDate, formatString } from "@/lib/i18n";
import { useJournal } from "@/lib/journal/context";
import { lastLesson } from "@/lib/journal/trading-day";
import type { DayPlanStore } from "@/lib/journal/use-day-plan";
import { clockOf } from "@/lib/market/sessions";
import { leftOver, moveEntry, unfinished } from "@/lib/companion/desk";
import { moreMessages } from "@/lib/companion/more-messages";
import { block, ChipButton, type PageProps } from "./parts";

function Line({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <li className={cn(block, "flex items-start gap-3")}><div className="min-w-0 flex-1"><h3 className="text-xs text-mu">{title}</h3><div className="break-words font-semibold">{children}</div></div>{action}</li>;
}

/** The day in one look: what is planned, when the market moves, what is left of the limit and what yesterday taught. */
export function BriefPage({ t, w, store, facts, go, day }: PageProps & { day: DayPlanStore }) {
  const { lang, showToast } = useApp();
  const { plans } = useJournal();
  const b = moreMessages(lang).brief, time = (at: number) => clockOf(at, facts.zone);
  const lesson = lastLesson(plans, facts.journalDay), tasks = unfinished(store.desk, facts.day), old = leftOver(store.desk, facts.day);
  const used = facts.limitPct === null && facts.planLossPct == null ? null : Math.max(facts.limitPct ?? 0, facts.planLossPct ?? 0), news = (facts.newsList ?? []).filter((e) => e.at > facts.now).slice(0, 3);
  const sessions = [...facts.openSessions.map((s) => formatString(t.now.sessionOpen, { name: t.sessions[s.id], time: time(s.end) })), ...(facts.session ? [formatString(t.now.sessionNext, { name: t.sessions[facts.session.id], time: time(facts.session.at) })] : [])];
  const bring = () => {
    let n = 0;
    const ok = store.updateDesk((d) => { n = 0; let next = d; for (const x of leftOver(d, facts.day)) { const moved = moveEntry(next, x.day, x.entry.id, facts.day); if (moved) { next = moved; n += 1; } } return next; });
    showToast(!ok ? t.look.failed : n ? formatString(b.moved, { n }) : b.full);
  };
  return (
    <div className="space-y-2" data-testid="companion-brief">
      <ul className="space-y-2">
        <Line title={b.plan} action={<ChipButton strong={!facts.hasPlan} onClick={() => go("day")}>{w.tools.names.list}</ChipButton>}>{day.plan?.day?.focus ? formatString(b.focus, { text: day.plan.day.focus }) : facts.hasPlan ? b.planYes : b.planNo}</Line>
        <Line title={b.session}>{sessions.length ? sessions.map((x) => <span key={x} className="block">{x}</span>) : t.now.sessionNone}</Line>
        <Line title={b.news} action={<ChipButton onClick={() => go("market")}>{w.pages.market}</ChipButton>}>{news.length ? news.map((e) => <span key={e.id} className="block">{time(e.at)} {e.title}</span>) : facts.newsStatus === "ready" ? b.newsNone : facts.newsStatus === "unknown" ? b.newsUnknown : b.newsLoading}</Line>
        <Line title={b.limit}><span className={used !== null && used >= 80 ? "text-danger" : ""}>{used === null ? b.limitNone : formatString(b.limitLeft, { pct: Math.max(0, Math.round(100 - used)) })}</span></Line>
        {lesson && <Line title={`${b.lesson}, ${formatDate(lang, new Date(`${lesson.date}T12:00:00Z`), { day: "numeric", month: "long", timeZone: "UTC" })}`}>{lesson.text}</Line>}
        <Line title={b.tasks}>{tasks.length ? tasks.slice(0, 5).map((e) => <span key={e.id} className="block">{e.at && `${e.at} `}{e.text}</span>) : b.tasksNone}</Line>
        {old.length > 0 && <Line title={b.old} action={<ChipButton onClick={bring} data-testid="companion-bring">{b.oldMove}</ChipButton>}>{old.slice(0, 5).map((x) => <span key={x.entry.id} className="block">{x.entry.text}</span>)}</Line>}
        <Line title={b.quests}>{facts.rest ? t.now.questsRest : formatString(t.now.questsDone, { done: facts.questsDone, total: facts.questsTotal })}</Line>
      </ul>
      <p className="px-1 text-[11px] text-mu">{b.note}</p>
    </div>
  );
}
