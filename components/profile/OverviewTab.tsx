"use client";

import presentation from "./ProfilePresentation.module.css";
import React from "react";
import Link from "next/link";
import { Award, Check, ChevronDown, Coins, Settings } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { xpForNextLevel } from "@/lib/game";
import { TITLES_CATALOG, titleDisplayName } from "@/lib/titles";
import { SocialStats } from "./SocialStats";
import { formatNumber, formatString } from "@/lib/i18n";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useBilling } from "@/lib/billing/context";
import { todaysQuests } from "@/lib/quests-view";
import { questShortTitle } from "@/components/quests/quest-text";
import { questReward } from "@/lib/quests";
import { recentAchievementViews } from "@/lib/journal/identity-evidence";
import { JournalActivity } from "./JournalActivity";
import { OverviewPlan } from "./OverviewPlan";
import { useProfileDisplay } from "./use-profile-display";

const action = "inline-flex min-h-11 items-center rounded text-xs font-semibold text-vi hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi";

function SubscriptionLink() {
  const { authState } = useAuth();
  const { dict } = useApp();
  if (authState !== "authenticated") return null;
  return <Link href="/profile/subscription" className={`${action} w-full justify-between rounded-xl border border-line bg-s1/70 px-3`}>{dict.plans.management.link}<span aria-hidden="true">→</span></Link>;
}

/** Saved GameContext values only: no ledger reconstruction or reward producer. */
function OverviewHeader({ onEditProfile }: { onEditProfile: () => void }) {
  const { dict, lang } = useApp(), { gameState } = useGame(), { authState } = useAuth();
  const { plan } = useBilling();
  const h = dict.profile.hero, next = xpForNextLevel(gameState.level);
  const title = TITLES_CATALOG.find(t => t.id === gameState.selectedTitle) || TITLES_CATALOG[0];
  return <header className="space-y-2 rounded-xl border border-line bg-s1/70 p-3" data-testid="overview-header">
    <div className={presentation.identity}>
      <h1 className={`${presentation.name} font-serif text-2xl font-bold leading-tight`} data-testid="profile-nickname">{gameState.name}</h1>
      <button type="button" data-testid="profile-settings" onClick={onEditProfile} aria-label={dict.profile.display.settings} title={dict.profile.display.settings} className={`${presentation.settings} grid shrink-0 place-items-center rounded-lg text-mu hover:bg-s2 hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi`}><Settings size={15} aria-hidden="true" /></button>
      {authState === "authenticated" ? <Link href="/plans" className={`${action} ${presentation.tier} shrink-0 border border-line px-2`}>{plan}</Link>
        : <span className={`${presentation.tier} shrink-0 rounded-md bg-vi/15 px-1.5 py-1 text-[10px] font-bold text-vi`}>{h.guest}</span>}
    </div>
    <p className="text-xs font-semibold text-vi"><span className="sr-only">{h.rank}: </span>{titleDisplayName(dict, title.id)}</p>
    {gameState.bio && <p className="whitespace-pre-line break-words text-xs text-mu" data-testid="profile-bio">{gameState.bio}</p>}
    <div className={presentation.progress}>
      <div className={`${presentation.xp} space-y-1`}>
        <div className={`${presentation.xpLabels} text-xs`}><span className="font-serif font-semibold">{formatString(h.level, { level: gameState.level })}</span><span className="tabular-nums text-mu">{formatString(h.xp, { xp: formatNumber(lang, gameState.xp), next: formatNumber(lang, next), nextLevel: gameState.level + 1 })}</span></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-s2" role="progressbar" aria-valuemin={0} aria-valuemax={next} aria-valuenow={gameState.xp} aria-label={formatString(h.level, { level: gameState.level })}><div className="h-full rounded-full bg-gradient-to-r from-pri to-vi" style={{ width: `${Math.min(100, Math.round(gameState.xp / next * 100))}%` }} /></div>
      </div>
      <Link href="/profile?tab=coins" scroll={false} aria-label={dict.profile.coinsTab.balance} className={`${action} ${presentation.balance} gap-1.5 rounded-lg bg-s2/60 px-2.5`}><Coins size={15} aria-hidden="true" /><span data-testid="overview-coins" className="tabular-nums">{formatNumber(lang, gameState.coins)}</span></Link>
    </div>
    <SocialStats compact />
  </header>;
}

export function OverviewTab({ onOpenAchievements, onEditProfile }: { onOpenAchievements: () => void; onEditProfile: () => void }) {
  const { display } = useProfileDisplay();
  const { dict, lang } = useApp(), { gameState, gameDay, economy, isLoaded } = useGame(), { isSpaceReady } = useAuth();
  const t = dict.profile.overviewV3, o = dict.profile.overviewV2;
  const server = economy.mode === "cloud_active" ? economy.achievements : null;
  const recent = recentAchievementViews(gameState, server, 2);
  const quests = todaysQuests(gameState, gameDay).core, done = quests.filter(q => gameState.completedQuestsToday[q.id]).length;
  const achievements = dict.profile.achievements as Record<string,string>;
  if (!isLoaded || !isSpaceReady) return <p role="status" className="p-3 text-sm text-mu">{t.loading}</p>;
  return <div className="space-y-3" data-testid="overview-v3">
    <OverviewHeader onEditProfile={onEditProfile} />
    {display.plan && <OverviewPlan />}
    <SubscriptionLink />
    {display.trading && <JournalActivity testId="overview-trader" compact />}
    {display.progress && <section className="space-y-2 rounded-xl border border-line bg-s1/70 p-3" aria-label={t.progress} data-testid="overview-progress">
      <h2 className="text-sm font-semibold">{t.progress}</h2>
      <div data-testid="overview-achievements">
        <header className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-semibold">{o.achievementsTitle}</h3><button type="button" className={action} onClick={onOpenAchievements}>{o.allAchievements} →</button></header>
        {server === undefined ? <p className="text-xs text-mu" role="status">{t.loading}</p> : server && !server.transferred ? <p className="text-xs text-mu">{t.achievementsPending}</p> : recent.length ? <ul className="space-y-1">{recent.map(({id,status}) => <li key={id} className="flex items-center gap-2 rounded-lg bg-s2/40 px-2 py-1.5">
          <Award size={15} className={status === "pending_review" ? "shrink-0 text-mu" : "shrink-0 text-go"} aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words text-xs">{achievements[id]}</span>
          {status !== "verified" && <span className="max-w-[45%] text-[10px] text-mu">{status === "pending_review" ? dict.profile.achievementsV2.pendingReview : dict.profile.achievementsV2.legacyAccepted}</span>}
        </li>)}</ul> : <p className="text-xs text-mu">{t.noAchievements}</p>}
      </div>
      <details className="group border-t border-line pt-1" data-testid="overview-quests"><summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"><span className="font-semibold">{o.questsTitle}</span><span className="flex items-center gap-1 text-mu">{formatString(o.questsDone, { done, total: quests.length })}<ChevronDown size={13} aria-hidden="true" className="group-open:rotate-180" /></span></summary>
        <ul className="space-y-1">{quests.map(q => <li key={q.id} className="flex min-h-9 items-center gap-2 text-xs"><span className="grid h-4 w-4 shrink-0 place-items-center rounded border border-edge" aria-hidden="true">{gameState.completedQuestsToday[q.id] && <Check size={12} />}</span><span className="min-w-0 flex-1 break-words">{questShortTitle(dict, lang, q)}</span><span className="shrink-0 text-[10px] text-mu">{questReward(q).coins > 0 ? formatString(dict.questsPage.todayTab.rewardXpCoins, questReward(q)) : formatString(dict.questsPage.todayTab.rewardXp, questReward(q))}</span></li>)}</ul><Link href="/quests" className={action}>{o.allQuests} →</Link>
      </details>
      <details className="group border-t border-line pt-1" data-testid="overview-goals"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{formatString(t.goals, { n: gameState.customGoals.length })}<ChevronDown size={13} aria-hidden="true" className="text-mu group-open:rotate-180" /></summary>
        {gameState.customGoals.length ? <ul className="space-y-1 text-xs">{gameState.customGoals.slice(0,4).map(g => <li key={g.id} className="break-words rounded-lg bg-s2/40 px-2 py-1.5">{g.title}</li>)}</ul> : <p className="text-xs text-mu">{t.noGoals}</p>}<Link className={action} href="/quests">{o.manageGoals} →</Link>
      </details>
    </section>}
  </div>;
}
