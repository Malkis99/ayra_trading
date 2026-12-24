"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { Modal, Tabs } from "@/components/ui";
import { CharacterStage } from "@/components/CharacterStage";
import { OverviewTab } from "@/components/profile/OverviewTab";
import { StatsTab } from "@/components/profile/StatsTab";
import { WardrobeTab } from "@/components/profile/WardrobeTab";
import { AchievementsTab } from "@/components/profile/AchievementsTab";
import { CoinsTab } from "@/components/profile/CoinsTab";
import { EditProfileTab } from "@/components/profile/EditProfileTab";
import { AppearanceSection } from "@/components/profile/AppearanceSection";
import { SlotPicker } from "@/components/profile/SlotPicker";
import { sameAppearance } from "@/lib/profile";
import type { AvatarAppearance } from "@/lib/avatar";
import type { SlotName } from "@/lib/items";
import { useProfileScroll } from "@/components/profile/use-profile-scroll";
import styles from "@/components/profile/ProfileLayout.module.css";
import { useProfileDisplay } from "@/components/profile/use-profile-display";
import { CompanionSection } from "@/components/companion/CompanionSection";
import { StageCompanion } from "@/components/companion/StageCompanion";
import type { ProfileJournalPeriod } from "@/lib/journal/profile-evidence";

const PROFILE_TABS = ["overview", "stats", "wardrobe", "achievements", "coins"] as const;
type ProfileTab = (typeof PROFILE_TABS)[number] | "edit";

function isTab(v: string | null): v is ProfileTab {
  return v === "edit" || (!!v && (PROFILE_TABS as readonly string[]).includes(v));
}

/** ?tab= value -> tab; links from before this layout still work (settings -> edit, character -> wardrobe). */
function tabFromParam(v: string | null): ProfileTab {
  if (v === "settings") return "edit";
  if (v === "character") return "wardrobe";
  return isTab(v) ? v : "overview";
}

/** URL of a tab; the editor remembers where it was opened from (?from=), so "Back" returns there. */
function tabUrl(pathname: string, tab: ProfileTab, from?: ProfileTab): string {
  if (tab === "overview") return pathname;
  if (tab === "edit" && from && from !== "edit" && from !== "overview") return `${pathname}?tab=edit&from=${from}`;
  return `${pathname}?tab=${tab}`;
}

type Pending = { kind: "tab"; tab: ProfileTab } | { kind: "href"; href: string };

/**
 * Profile: the original character on the left, tabs and independently scrolling content on the right.
 * On phones: one natural scroll flow, stage first, then sticky tabs and the active panel.
 * Every tab change is a history entry (?tab=), so the browser Back button and reload work.
 */
export default function ProfilePage() {
  const { dict, showToast } = useApp();
  const { gameState, updateAvatarAppearance } = useGame();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = tabFromParam(params.get("tab"));
  const scroll = useProfileScroll(tab);
  const fromParam = params.get("from");
  const editFrom: ProfileTab = isTab(fromParam) && fromParam !== "edit" ? fromParam : "overview";
  const navigationTab = tab === "edit" ? editFrom : tab;
  const { owner } = useProfileDisplay();
  const [statsSelection, setStatsSelection] = useState<{ owner: string; period: ProfileJournalPeriod }>({ owner, period: "30d" });
  const statsPeriod = statsSelection.owner === owner ? statsSelection.period : "30d";
  const previousTab = useRef(tab);
  useEffect(() => {
    if (previousTab.current === "edit" && tab !== "edit") {
      const target = tab === "overview" ? document.querySelector<HTMLElement>('[data-testid="profile-settings"]') : null;
      (target ?? document.getElementById(`profile-tab-${navigationTab}`))?.focus({ preventScroll: true });
    }
    previousTab.current = tab;
  }, [tab, navigationTab]);
  const t = dict.profile.tabsV3;
  const c = dict.profile.characterV2;

  // Appearance draft: shown on the stage at once, saved with "Save"
  const saved = gameState.profile.appearance;
  const [draft, setDraft] = useState<AvatarAppearance>(saved);
  const appearanceDirty = !sameAppearance(draft, saved);
  const savedKey = `${saved.skinTone}|${saved.hairstyle}|${saved.hairColor}|${saved.outfit}`;
  const lastSavedKey = useRef(savedKey);
  useEffect(() => {
    // the saved look changed elsewhere (other tab, first load): follow it
    if (lastSavedKey.current !== savedKey) {
      lastSavedKey.current = savedKey;
      setDraft({ ...saved });
    }
  }, [savedKey, saved]);

  const saveDraft = useCallback(() => {
    updateAvatarAppearance({ ...draft, stageBackground: saved.stageBackground });
    showToast(c.saved);
  }, [draft, saved.stageBackground, updateAvatarAppearance, showToast, c.saved]);

  // Edit profile form: unsaved changes are reported here so leaving asks first
  const [editDirty, setEditDirty] = useState(false);
  const saveEditRef = useRef<(() => Promise<boolean>) | null>(null);

  const [slot, setSlot] = useState<SlotName | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  /** What would be lost by leaving the current tab. */
  const leavingDirty = (tab === "wardrobe" && appearanceDirty) || (tab === "edit" && editDirty);

  const switchTab = useCallback(
    (next: ProfileTab) => router.push(tabUrl(pathname, next, tab), { scroll: false }),
    [router, pathname, tab]
  );
  const go = useCallback(
    (next: ProfileTab) => {
      if (next === tab) return;
      if (leavingDirty) {
        setPending({ kind: "tab", tab: next });
        return;
      }
      switchTab(next);
    },
    [tab, leavingDirty, switchTab]
  );
  const exitEditor = useCallback(() => go(editFrom), [go, editFrom]);

  // Esc closes the editor (unless a dialog or an open list handles it first)
  useEffect(() => {
    if (tab !== "edit") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="listbox"]')) return;
      e.preventDefault();
      exitEditor();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, exitEditor]);

  // Unsaved changes: app links (sidebar, top bar) ask first; closing or reloading the page gets the browser prompt
  const anyDirty = appearanceDirty || editDirty;
  useEffect(() => {
    if (!anyDirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === pathname && url.search === window.location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      setPending({ kind: "href", href: url.pathname + url.search + url.hash });
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [anyDirty, pathname]);

  const proceed = (p: Pending) => {
    setPending(null);
    if (p.kind === "tab") switchTab(p.tab);
    else router.push(p.href);
  };
  const discardAndProceed = (p: Pending) => {
    setDraft({ ...saved });
    setEditDirty(false);
    proceed(p);
  };
  const saveAndProceed = async (p: Pending) => {
    if (appearanceDirty) saveDraft();
    if (editDirty && saveEditRef.current) {
      const ok = await saveEditRef.current();
      if (!ok) {
        // e.g. nickname refused: stay in the editor, the reason is shown under the field
        setPending(null);
        return;
      }
    }
    proceed(p);
  };

  const btn = "inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi";

  return (
    <div ref={scroll.root} className={styles.layout} data-testid="profile-layout">
      <aside ref={scroll.stage} className={styles.stage}>
        <div className="relative">
          <CharacterStage appearance={draft} onSlotClick={setSlot} selectedSlot={slot} />
          {/* The companion stands beside the character: a layer over the scene box of the stage (same heights) */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[45dvh] min-h-[300px] items-end justify-center pb-[12%] lg:h-[min(80vh,700px)] lg:min-h-[600px] lg:pb-[70px]">
            <div className="flex w-full -translate-x-[27%] justify-center lg:-translate-x-[21%] [&>button]:pointer-events-auto">
              <StageCompanion />
            </div>
          </div>
        </div>
      </aside>
      <div className={styles.right}>
        <div className={styles.tabs} data-testid="profile-tabs">
          <Tabs idPrefix="profile" label={t.label} value={navigationTab} onChange={go} items={PROFILE_TABS.map((id) => ({ id, label: t[id] }))} />
        </div>
        <div ref={scroll.content} className={styles.content} data-testid="profile-content-scroll">
      <section
        role="tabpanel"
        id={`profile-panel-${navigationTab}`}
        aria-labelledby={`profile-tab-${navigationTab}`}
        key={tab}
        tabIndex={0}
        className={`${styles.panel} motion-safe:animate-[ayraFade_200ms_ease-out]`}
      >
        {tab === "overview" && <OverviewTab onOpenAchievements={() => go("achievements")} onEditProfile={() => go("edit")} />}
        {tab === "stats" && <StatsTab period={statsPeriod} onPeriodChange={period => setStatsSelection({ owner, period })} />}
        {tab === "wardrobe" && (
          <div className="space-y-4">
            <AppearanceSection draft={draft} onChange={setDraft} dirty={appearanceDirty} onSave={saveDraft} onReset={() => setDraft({ ...saved })} />
            <CompanionSection />
            <WardrobeTab />
          </div>
        )}
        {tab === "achievements" && <AchievementsTab />}
        {tab === "coins" && <CoinsTab />}
        {tab === "edit" && <EditProfileTab onExit={exitEditor} onDirtyChange={setEditDirty} saveRef={saveEditRef} />}
      </section>
        </div>
      </div>

      <SlotPicker slot={slot} onClose={() => setSlot(null)} />

      <Modal
        isOpen={pending !== null}
        onClose={() => setPending(null)}
        title={c.unsavedTitle}
        closeLabel={c.stay}
        size="sm"
        data-testid="unsaved-dialog"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setPending(null)} className={`${btn} text-mu hover:bg-s2 hover:text-tx`}>
              {c.stay}
            </button>
            <button type="button" onClick={() => pending && discardAndProceed(pending)} className={`${btn} border border-edge text-tx hover:border-short/60 hover:text-short`}>
              {c.discard}
            </button>
            <button type="button" onClick={() => pending && void saveAndProceed(pending)} className={`${btn} bg-pri text-white hover:brightness-110`}>
              {c.save}
            </button>
          </div>
        }
      >
        <p className="text-sm text-mu">{tab === "edit" ? dict.profile.edit.changed : c.unsavedText}</p>
      </Modal>
    </div>
  );
}
