"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import { ITEMS, SLOT_KEY_MAP, SlotName } from "@/lib/items";
import { calculateStats, getCharacterPower, exportProfileDataJSON, StatKey } from "@/lib/stats";
import { ChronicleEntry, xpForNextLevel } from "@/lib/game";
import { GAME_CONFIG } from "@/lib/game-config";
import { formatString } from "@/lib/i18n";
import { AppStorage } from "@/lib/storage";
import { focusStorage } from "@/lib/storage/market-focus";
import { captureMarketAccount } from "@/lib/market/account-scope";
import { achievementViews } from "@/lib/journal/identity-evidence";
import { itemState } from "@/lib/profile";
import { useProfileDisplay } from "./use-profile-display";
import { profileStatisticsStorage } from "@/lib/storage/profile-statistics";
import { Shield, TrendingUp, Brain, Target, Smile, BookOpen, Activity, Zap, Download } from "lucide-react";

export function ProfileProgress() {
  const { owner } = useProfileDisplay();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(profileStatisticsStorage.read(owner)), [owner]);
  const { dict, showToast } = useApp(), t = dict.profile.statisticsV2;
  const { gameState, economy } = useGame();
  const { getAllRecords } = useJournal();
  const statsMap = calculateStats(gameState);
  const handleExportJSON = async () => {
    const scope = captureMarketAccount(() => AppStorage.getUserId());
    try {
      const profileData = JSON.parse(exportProfileDataJSON(gameState, getAllRecords()));
      const marketFocus = await focusStorage.exportSpace(AppStorage.getActiveSpaceId());
      if (!scope.current()) return;
      const blob = new Blob([JSON.stringify({ ...profileData, marketFocus }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const todayStr = new Date().toISOString().split("T")[0];
      const a = document.createElement("a");
      a.href = url;
      a.download = `ayra-profile-${gameState.name || "TraderOne"}-${todayStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(dict.profile.statsTab.downloadedToast);
    } catch { if (scope.current()) showToast(dict.market.focus.exportError); }
    finally { scope.dispose(); }
  };


  const renderChronicleItem = (entry: ChronicleEntry, idx: number) => {
    let text = "";
    if (typeof entry === "string") {
      text = entry;
    } else {
      switch (entry.type) {
        case "characterCreated":
          text = dict.chronicleEvents.characterCreated;
          break;
        case "questDone":
          text = formatString(dict.chronicleEvents.questDone, {
            title: entry.title,
            xp: entry.xp,
          });
          break;
        case "levelUp":
          text = formatString(dict.chronicleEvents.levelUp, { level: entry.level });
          break;
        case "dailyReward":
          text = formatString(dict.chronicleEvents.dailyReward, { coins: entry.coins });
          break;
        case "firstAction":
          text = formatString(dict.chronicleEvents.firstAction, {
            what: dict.chronicleEvents.firstActionKinds[entry.kind] ?? entry.kind,
            coins: entry.coins,
            xp: entry.xp,
          });
          break;
        case "personalPath": {
          // QH-8.5: a completed personal path, with the XP it actually paid
          const category = dict.personalQuests.categories[entry.category]?.name ?? entry.category;
          text = entry.rank
            ? formatString(dict.chronicleEvents.personalPath, { category, rank: dict.personalQuests.ranks[entry.rank], days: entry.days, xp: entry.xp })
            : formatString(dict.chronicleEvents.personalPathNoRank, { category, days: entry.days });
          break;
        }
        case "weekTrophy":
          text = formatString(dict.chronicleEvents.weekTrophy, { name: dict.questsPage.q2.boss.names[entry.boss] ?? entry.boss });
          break;
        case "planChanged":
          text = formatString(dict.chronicleEvents.planChanged, { plan: entry.plan });
          break;
        case "itemEquipped": {
          const itemObj = entry.itemId != null ? ITEMS[entry.itemId] : null;
          const nameKeyShort = itemObj ? itemObj.nameKey.replace("items.", "") : "";
          const name =
            itemObj && (dict.items as any)[nameKeyShort]
              ? (dict.items as any)[nameKeyShort]
              : entry.name || "";
          text = formatString(dict.chronicleEvents.itemEquipped, { name });
          break;
        }
        case "itemUnequipped": {
          const slotKey = SLOT_KEY_MAP[entry.slot as SlotName] || "top";
          const slotName = (dict.slots as any)[slotKey] || entry.slot;
          text = formatString(dict.chronicleEvents.itemUnequipped, { name: slotName });
          break;
        }
        case "titleSelected":
          text = `${dict.chronicleEvents.profileUpdated}: ${entry.titleId}`;
          break;
        case "titleUnlocked":
          text = `${dict.chronicleEvents.profileUpdated}: ${entry.titleId}`;
          break;
        case "achievementUnlocked": {
          const achKey = entry.achievementId || "";
          const achTitle =
            achKey && (dict.profile.achievements as any)[achKey]
              ? (dict.profile.achievements as any)[achKey]
              : entry.title || "";
          text = formatString(dict.chronicleEvents.achievementUnlocked, {
            title: achTitle,
          });
          break;
        }
        case "postPublished":
          text = dict.chronicleEvents.postPublished;
          break;
        case "profileUpdated":
          text = dict.chronicleEvents.profileUpdated;
          break;
        case "legacy":
          text = formatString(dict.chronicleEvents.legacy, { text: entry.text });
          break;
        default:
          text = JSON.stringify(entry);
      }
    }

    return (
      <div key={idx} className="flex items-center gap-2.5 p-2.5 rounded-xl border border-line/60 bg-s2/40 text-xs text-tx">
        <span className="w-2 h-2 rounded-full bg-vi flex-none" />
        <span className="truncate">{text}</span>
      </div>
    );
  };


  const statIcons: Record<StatKey, React.ComponentType<{ size?: number | string; className?: string }>> = {
    discipline: Shield,
    trading: TrendingUp,
    intelligence: Brain,
    focus: Target,
    psychology: Smile,
    knowledge: BookOpen,
    endurance: Activity,
    strength: Zap,
  };

  const server = economy.mode === "cloud_active" ? economy.achievements : null;
  const views = achievementViews(gameState, server);
  const achievementsReady = server === null || !!server?.transferred;
  const verified = views.filter(row => row.status === "verified").length;
  const legacy = views.filter(row => row.status === "legacy_accepted").length;
  const pending = views.filter(row => row.status === "pending_review").length;
  const available = ITEMS.filter(item => itemState(item, gameState) !== "locked").length;
  return <details open={open} onToggle={event => { const next = event.currentTarget.open; setOpen(next); if (next !== profileStatisticsStorage.read(owner)) profileStatisticsStorage.write(owner, next); }} className="rounded-xl border border-line bg-s1/70 p-3" data-testid="statistics-progress">
    <summary className="min-h-11 cursor-pointer rounded text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{t.extended}</summary>
    <div className="space-y-3 pt-2">
      <p className="text-xs text-mu">{t.now}</p>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div><dt className="text-mu">{dict.profile.statsTab.summary.characterPower}</dt><dd className="font-semibold">{getCharacterPower(statsMap)}</dd></div>
        <div><dt className="text-mu">{t.levelXP}</dt><dd className="font-semibold">{formatString(dict.profile.hero.level,{level:gameState.level})} · {gameState.xp} / {xpForNextLevel(gameState.level)} XP</dd></div>
        <div><dt className="text-mu">{t.balance}</dt><dd><Link className="text-vi hover:underline" href="/profile?tab=coins" scroll={false}>{gameState.coins} Coins</Link></dd></div>
        <div><dt className="text-mu">{dict.profile.statsTab.summary.streak}</dt><dd>{gameState.currentStreak} / {gameState.bestStreak}</dd></div>
      </dl>
      <div className="grid grid-cols-2 gap-2">{(Object.keys(statsMap) as StatKey[]).map(key => {const stat=statsMap[key],Icon=statIcons[key];return <div key={key} className="min-w-0 rounded-lg border border-line bg-s2/30 p-2 text-xs">
        <div className="flex items-center gap-1.5"><Icon size={13} aria-hidden="true"/><span className="break-words font-semibold">{dict.stats[key]}</span></div><p className="mt-1 text-mu">{dict.topbar.level} {stat.level}</p>
        <p className="mt-1 text-[11px] text-mu">{dict.profile.statsTab.characteristics.develops} {GAME_CONFIG.STAT_DEVELOPED_BY_CATEGORIES[key].map(cat => dict.categories[cat as keyof typeof dict.categories]).join(", ")}</p>
      </div>;})}</div>
      <p className="text-[11px] text-mu">{dict.profile.statsTab.footerDisclaimer}</p>
      <dl className="grid grid-cols-2 gap-2 border-t border-line pt-2 text-xs">
        <div><dt className="text-mu">{t.verified}</dt><dd data-testid="statistics-achievements">{achievementsReady ? verified + "/" + views.length : dict.profile.journalEvidence.loading}</dd>{achievementsReady && legacy>0 && <p className="text-mu">{formatString(t.legacy,{n:legacy})}</p>}{achievementsReady && pending>0 && <p className="text-mu">{formatString(t.pending,{n:pending})}</p>}</div>
        <div><dt className="text-mu">{t.available}</dt><dd>{available} / {ITEMS.length}</dd></div>
        <div><dt className="text-mu">{dict.profile.statsTab.collection.equipped}</dt><dd>{Object.values(gameState.equipment).filter(id => id !== null && id !== undefined).length}</dd></div>
        <div><dt className="text-mu">{dict.profile.statsTab.collection.titlesOpened}</dt><dd>{gameState.unlockedTitles.length}</dd></div>
      </dl>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-vi"><Link href="/profile?tab=achievements" scroll={false}>{dict.profile.tabsV3.achievements} →</Link><Link href="/profile?tab=wardrobe" scroll={false}>{dict.profile.tabsV3.wardrobe} →</Link><Link href="/quests">{dict.profile.statsTab.characteristics.howToLevel} →</Link></div>
      <p className="text-xs text-mu">{dict.profile.statsTab.community.posts}: {gameState.posts.length}</p>
      <section className="space-y-1 border-t border-line pt-2" aria-label={dict.profile.statsTab.milestones.title}><h3 className="text-xs font-semibold">{dict.profile.statsTab.milestones.title}</h3>{gameState.chronicle.length ? gameState.chronicle.slice(0,10).map(renderChronicleItem) : <p className="text-xs text-mu">{t.emptyChronicle}</p>}</section>
      <button type="button" onClick={handleExportJSON} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-xs text-vi hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"><Download size={14} aria-hidden="true"/>{dict.profile.statsTab.exportJsonBtn}</button>
    </div>
  </details>;
}
