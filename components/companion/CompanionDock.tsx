"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { COMPANION_MANNERS, COMPANION_SIZES, wearUnlocked, type CompanionMood } from "@/lib/companion/model";
import { companionMessages } from "@/lib/companion/messages";
import { LATER_MS, markDone, markSaid, pickNudge, type Nudge, type NudgeAction } from "@/lib/companion/nudges";
import { hush, speak } from "@/lib/companion/speech";
import { useCompanion } from "@/lib/companion/use-companion";
import { useCompanionFacts } from "@/lib/companion/use-facts";
import { Companion } from "./Companion";
import { CompanionPanel } from "./CompanionPanel";
import { companionName, NudgeActions, nudgeText } from "./NudgeParts";
import styles from "./companion.module.css";
import { onCompanionOpen, type CompanionTab } from "./ui-event";

/** A page settles first; then the companion may say something. */
const FIRST_WORD_MS = 5000;
const SOFT_BUBBLE_MS = 25_000;
/** On its own the figure moves a little and then rests: continuous motion would keep the page busy and drain a phone. */
const MOVE_MS = 4500, REST_MS = 7500;
/** On a phone a bubble covers the page, so only what the person asked for, or a loss limit, opens one; the rest is a dot. */
const opensOnPhone = (n: Nudge) => n.id === "reminder" || n.id === "limit";
const isPhone = () => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 767px)").matches;

/**
 * The companion on every page of the app: the figure in the corner, one remark at a time, and its panel. Mounted by the
 * Shell only inside the app (never on sign-in, onboarding or for a visitor without a space).
 */
export function CompanionDock() {
  const { lang, focusMode, showToast } = useApp();
  const { gameState } = useGame();
  const pathname = usePathname();
  const store = useCompanion();
  const { settings, state, updateState, owner } = store;
  const [tab, setTab] = useState<CompanionTab | null>(null);
  const [bubble, setBubble] = useState<Nudge | null>(null);
  const [flash, setFlash] = useState<CompanionMood | null>(null);
  const [awake, setAwake] = useState(false);
  const [hovered, setHovered] = useState(false);
  /** A remark waiting behind the dot on a phone. */
  const [hint, setHint] = useState<Nudge | null>(null);
  /** What the companion says when its panel opens after a remark. */
  const [opening, setOpening] = useState<Nudge | null>(null);
  const [resting, setResting] = useState(false);
  const facts = useCompanionFacts(settings.on || tab !== null);
  const t = companionMessages(lang);
  const onProfile = pathname === "/profile"; // there it stands next to the person's character

  useEffect(() => {
    const off = onCompanionOpen((asked) => { setBubble(null); setHint(null); setOpening(null); setTab(asked); });
    const timer = setTimeout(() => setAwake(true), FIRST_WORD_MS);
    return () => { off(); clearTimeout(timer); hush(); };
  }, []);
  // another account: nothing of the previous one stays on the screen
  const shownFor = useRef(owner);
  useEffect(() => {
    if (shownFor.current === owner) return;
    shownFor.current = owner;
    setBubble(null);
    setHint(null);
    setTab(null);
  }, [owner]);
  useEffect(() => {
    const timer = setTimeout(() => setResting((r) => !r), resting ? REST_MS : MOVE_MS);
    return () => clearTimeout(timer);
  }, [resting]);

  const react = useCallback((mood: CompanionMood, ms: number) => {
    setFlash(mood);
    setTimeout(() => setFlash((m) => (m === mood ? null : m)), ms);
  }, []);

  const latest = useRef({ bubble, tab, settings, state, lang, name: gameState.name });
  latest.current = { bubble, tab, settings, state, lang, name: gameState.name };
  useEffect(() => {
    if (!awake || !facts || focusMode) return;
    const l = latest.current;
    if (l.bubble || l.tab || document.visibilityState === "hidden" || document.querySelector('[role="dialog"]')) return;
    const next = pickNudge(l.settings, l.state, facts);
    if (!next || !updateState((s) => markSaid(s, next, facts))) return; // unsaved memory would repeat the same words
    const onPhone = isPhone();
    if (onPhone && !opensOnPhone(next)) return setHint(next);
    setHint(null);
    setBubble(next);
    react("talk", 3600);
    if (l.settings.aloud) speak(nudgeText(companionMessages(l.lang), next, l.settings, l.name), l.lang);
  }, [awake, facts, focusMode, settings, updateState, react]);
  useEffect(() => { if (focusMode) { setBubble(null); setHint(null); hush(); } }, [focusMode]);
  useEffect(() => {
    if (!bubble || hovered || bubble.id === "reminder" || bubble.id === "limit") return;
    const timer = setTimeout(() => setBubble(null), SOFT_BUBBLE_MS);
    return () => clearTimeout(timer);
  }, [bubble, hovered]);
  // the person works with the page: a soft remark gets out of the way
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bubble || bubble.id === "reminder" || bubble.id === "limit") return;
    const away = (e: Event) => { if (!dock.current?.contains(e.target as Node)) setBubble(null); };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [bubble]);

  const act = (action: NudgeAction, nudge: Nudge) => {
    hush();
    // success is said, and the remark closed, only after it was really saved
    if (action === "done" && facts && !updateState((s) => markDone(s, facts.day, String(nudge.params.id)))) return showToast(t.look.failed);
    if (action === "later" && !updateState((s) => ({ ...s, later: { ...s.later, [nudge.key]: Date.now() + LATER_MS } }))) return showToast(t.look.failed);
    setBubble(null);
    if (action === "gate") return setTab("gate");
    if (action === "look") return setTab("look");
    if (action === "panel") { setOpening(nudge); return setTab("now"); }
    if (action === "done" && facts) {
      react("done", 2400);
      return showToast(t.cheer[COMPANION_MANNERS.indexOf(settings.manner)]);
    }
    if (action === "later") return showToast(t.laterOk);
    setTab(null); // a link to a page
  };

  if (!facts) return null;
  const mine = companionName(t, settings);
  const night = facts.minute >= 23 * 60 || facts.minute < 6 * 60;
  const mood: CompanionMood = flash ?? (bubble ? bubble.mood : hint ? "wait" : focusMode || night ? "sleep" : "idle");
  return (
    <>
      {settings.on && (!onProfile || bubble) && (
        <div className="pointer-events-none fixed bottom-[calc(64px+env(safe-area-inset-bottom))] right-2 z-30 flex max-w-[calc(100vw-16px)] flex-col items-end gap-1 md:bottom-3 md:right-4" data-testid="companion-dock" ref={dock}>
          {bubble && (
            <div role="status" data-testid="companion-bubble" data-nudge={bubble.id} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setHovered(true)} onBlur={() => setHovered(false)}
              className="pointer-events-auto w-[280px] max-w-full rounded-2xl rounded-br-sm border border-vi/50 bg-s1/95 p-3 shadow-float backdrop-blur motion-safe:animate-[ayraFade_200ms_ease-out]">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 break-words text-sm text-tx"><span className="mb-0.5 block text-[11px] font-semibold text-vi">{mine}</span>{nudgeText(t, bubble, settings, gameState.name)}</p>
                <button type="button" onClick={() => { setBubble(null); hush(); }} aria-label={t.closeBubble} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-mu hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi md:h-9 md:w-9"><X size={16} aria-hidden="true" /></button>
              </div>
              <div className="mt-2"><NudgeActions nudge={bubble} t={t} onAction={act} /></div>
            </div>
          )}
          {!onProfile && (
            <button type="button" onClick={() => { setOpening(hint ?? bubble); setHint(null); setBubble(null); setTab("now"); }} aria-haspopup="dialog" aria-label={`${t.open}: ${mine}${hint ? `. ${nudgeText(t, hint, settings, gameState.name)}` : ""}`} title={mine} data-testid="companion-open"
              style={{ width: COMPANION_SIZES[settings.size] }}
              className={cn(styles.dock, "pointer-events-auto rounded-2xl transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi motion-safe:hover:scale-105 max-md:!w-14", settings.size === "l" && "max-md:!w-[72px]")}>
              <Companion skin={settings.skin} color={settings.color} wear={wearUnlocked(settings.wear, gameState.level) ? settings.wear : "none"} mood={mood} rest={resting && mood !== "talk" && mood !== "done"} className="h-auto w-full" />
              {hint && <span aria-hidden="true" className="absolute right-0 top-1 h-3.5 w-3.5 rounded-full border-2 border-ink bg-vi" data-testid="companion-dot" />}
            </button>
          )}
        </div>
      )}
      {tab && <CompanionPanel store={store} facts={facts} tab={tab} onTab={setTab} opening={opening && nudgeText(t, opening, settings, gameState.name)} onClose={() => setTab(null)} onAction={act} />}
    </>
  );
}
