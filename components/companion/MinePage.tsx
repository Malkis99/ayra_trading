"use client";

import React from "react";
import Link from "next/link";
import { Check, Circle, Cloud } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { questShortTitle } from "@/components/quests/quest-text";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { PUBLISHED_MATERIAL_VERSIONS } from "@/content/academy/published";
import { overview } from "@/lib/academy/progress";
import { loc, topicById, topicHref } from "@/lib/academy/registry";
import { useAcademyProgress } from "@/lib/academy/use-progress";
import { useAuth } from "@/lib/auth/auth-context";
import { moreMessages } from "@/lib/companion/more-messages";
import { WORLDS, type Category } from "@/lib/companion/worlds";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { formatNumber, formatString } from "@/lib/i18n";
import { useJournal } from "@/lib/journal/context";
import { accountBalance } from "@/lib/journal/trading-day";
import { instrumentName } from "@/lib/market/instruments";
import { useChartNotes, useWatchlist } from "@/lib/market/watchlist-store";
import { useUnreadCount } from "@/lib/notifications/use-notifications";
import { todaysQuests } from "@/lib/quests-view";
import { CompanionSyncLine } from "./CompanionSwitch";
import { block, cash, chip, ring, type PageProps } from "./parts";

const CATALOG = { materials: PUBLISHED_MATERIAL_VERSIONS, practice: PRACTICE_CATALOG };
const HREF: Record<Category, string> = { person: "/profile", quests: "/quests", journal: "/journal", market: "/market", academy: "/academy" };

function Numbers({ list }: { list: [string, React.ReactNode][] }) {
  return <dl className="grid grid-cols-3 gap-x-2 gap-y-2.5">{list.map(([label, value]) => <div key={label} className="flex min-w-0 flex-col-reverse justify-end"><dt className="text-[11px] leading-tight text-mu">{label}</dt><dd className="break-words text-sm font-semibold tabular-nums">{value}</dd></div>)}</dl>;
}

/**
 * Everything the site knows about the person, by the worlds of AYRA and their categories. Read from the same stores as the
 * pages themselves, so it changes together with them; nothing is copied.
 */
export function MinePage({ facts, leave }: PageProps) {
  const { dict, lang } = useApp();
  const { gameState, gameDay } = useGame();
  const { user } = useAuth();
  const { accounts, trades, strategies, notes, plans, cloudStatus } = useJournal();
  const [watch] = useWatchlist(), [marketNotes] = useChartNotes();
  const academy = useAcademyProgress(), unread = useUnreadCount(user?.id);
  const m = moreMessages(lang).mine, active = accounts.filter((a) => !a.archivedAt), quests = facts.rest ? [] : todaysQuests(gameState, gameDay).core;
  const live = notes.filter((n) => !n.deletedAt), last = [...live].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const study = academy.snapshot?.support === "ok" ? overview(academy.snapshot.reading.progress, CATALOG) : null;
  const of = (x: { done: number; total: number }) => formatString(m.ofAll, x), empty = (text: string) => <p className="text-mu">{text}</p>;
  const blocks: Record<Category, React.ReactNode> = {
    person: <Numbers list={[[m.level, gameState.level], [m.coins, formatNumber(lang, gameState.coins)], [m.streak, gameState.currentStreak], ...(user ? [[m.unread, unread] as [string, React.ReactNode]] : [])]} />,
    quests: facts.rest ? empty(m.rest) : !quests.length ? empty(m.noQuests) : (
      <ul className="space-y-1.5">{quests.map((q) => { const done = !!gameState.completedQuestsToday[q.id]; return <li key={q.id} className="flex gap-2" data-done={done}>{done ? <Check size={15} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> : <Circle size={15} className="mt-0.5 shrink-0 text-mu" aria-hidden="true" />}<span className={cn("min-w-0 break-words", done && "text-mu line-through")}>{questShortTitle(dict, lang, q)}</span></li>; })}</ul>
    ),
    journal: (
      <div className="space-y-3">
        {!active.length ? empty(m.noAccounts) : <ul aria-label={m.accounts} className="space-y-1">{active.map((a) => { const money = accountBalance(a, trades); return <li key={a.id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{a.name}</span><b className="shrink-0 tabular-nums">{money === null ? "–" : cash(money, a.currency, lang)}</b></li>; })}</ul>}
        <Numbers list={[[m.trades, trades.length], [m.openTrades, trades.filter((x) => x.status === "open").length], [m.plans, plans.length], [m.strategies, strategies.filter((s) => !s.archivedAt).length], [m.notes, live.length]]} />
        {last && <p className="text-xs text-mu">{m.lastNote}: <Link href="/journal?tab=notes" onClick={leave} className="break-words text-tx underline-offset-2 hover:underline">{last.title || last.body.slice(0, 80)}</Link></p>}
        <p className={cn("flex items-center gap-1.5 text-xs", cloudStatus.state === "synced" ? "text-success" : "text-mu")} data-testid="companion-cloud" data-state={cloudStatus.state}><Cloud size={14} className="shrink-0" aria-hidden="true" />{m.cloud[cloudStatus.state]}</p>
      </div>
    ),
    market: (
      <div className="space-y-3">
        {!watch.ids.length ? empty(m.noWatch) : <ul aria-label={m.watch} className="flex flex-wrap gap-1.5">{watch.ids.map((id) => <li key={id} className="rounded-sm bg-s2 px-2 py-1 text-xs">{instrumentName(id, dict.market.instruments)}</li>)}</ul>}
        <Numbers list={[[m.marketNotes, Object.keys(marketNotes).length]]} />
      </div>
    ),
    academy: study && (
      <div className="space-y-3">
        <Numbers list={[[m.studied, of(study.materials)], [m.practice, of(study.practice)]]} />
        {study.inProgress.map((id) => topicById(id)).filter((x) => !!x).slice(0, 3).map((x) => <p key={x!.id} className="text-xs text-mu">{m.going}: <Link href={topicHref(x!)} onClick={leave} className="text-tx underline-offset-2 hover:underline">{loc(x!.title, lang)}</Link></p>)}
      </div>
    ),
  };
  return (
    <div className="space-y-4" data-testid="companion-mine">
      <p className="px-1 text-xs text-mu">{m.hint}</p>
      <div className={cn(block, "space-y-1.5")}><h3 className="font-semibold">{moreMessages(lang).sync.title}</h3><CompanionSyncLine /></div>
      {WORLDS.map((world) => world.categories.length > 0 && (
        <section key={world.id} aria-labelledby={`companion-world-${world.id}`} className="space-y-2" data-world={world.id}>
          <h3 id={`companion-world-${world.id}`} className="px-1 font-serif text-base font-bold">AYRA {world.name}</h3>
          {world.categories.map((c: Category) => (
            <div key={c} className={cn(block, "space-y-2.5")} data-category={c}>
              <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">{m.categories[c]}</h4><Link href={HREF[c]} onClick={leave} aria-label={`${m.open}: ${m.categories[c]}`} className={chip()}>{m.open}</Link></div>
              {blocks[c]}
            </div>
          ))}
        </section>
      ))}
      <p className="px-1 text-xs text-mu">{WORLDS.filter((x) => !x.href).map((x) => `AYRA ${x.name}`).join(", ")}: {m.soon.toLowerCase()}. <Link href="/universe?back=1" onClick={leave} className={cn("text-vi underline-offset-2 hover:underline", ring)}>{m.worlds}</Link></p>
    </div>
  );
}
