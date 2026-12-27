"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { formatString } from "@/lib/i18n";
import { COMPANION_MANNERS, wearUnlocked, type CompanionMood } from "@/lib/companion/model";
import { changeEntry, moveEntry, unfinished } from "@/lib/companion/desk";
import { companionMessages } from "@/lib/companion/messages";
import { moreMessages } from "@/lib/companion/more-messages";
import { addDaysToKey } from "@/lib/day-key";
import { isOwn, LATER_MS, markDone, markSaid, pickNudge, type Nudge, type NudgeAction } from "@/lib/companion/nudges";
import { findPlace, isHere, partOf, PLACES, tourOf, type PlaceId } from "@/lib/companion/places";
import { isBack, reactionTo, type Pulse } from "@/lib/companion/reactions";
import { hush, speak } from "@/lib/companion/speech";
import { useCompanionCloudSync } from "@/lib/companion/cloud-sync";
import { useCompanion } from "@/lib/companion/use-companion";
import { useCompanionFacts } from "@/lib/companion/use-facts";
import { GAIT } from "@/lib/companion/walk";
import { windowMessages } from "@/lib/companion/window-messages";
import { AppStorage } from "@/lib/storage";
import { dayMessages } from "@/lib/journal/day-messages";
import { setDayStatus } from "@/lib/journal/trading-day";
import { useDayPlan } from "@/lib/journal/use-day-plan";
import type { DayStage } from "./DayPage";
import { AlarmBell } from "./AlarmBell";
import { accentStyle, ClosedEdge, CompanionPanel } from "./CompanionPanel";
import { companionName, NudgeActions, nudgeText } from "./NudgeParts";
import { chip, ChipButton } from "./parts";
import { isPhone } from "./screen";
import { isOpenKeys, onCompanionAsk, type CompanionTab } from "./ui-event";
import { Walker } from "./Walker";

/** A page settles first; then the companion may say something. */
const FIRST_WORD_MS = 5000;
/** A form or a dialog closes first; then the companion answers to what was saved. */
const ANSWER_MS = 700;
const SOFT_BUBBLE_MS = 25_000, THOUGHT_MS = 9000;
/** A page is looked at for a while before the companion offers to show it around. */
const OFFER_MS = 45_000;
/** On its own the figure moves a little and then rests: continuous motion would keep the page busy and drain a phone. */
const MOVE_MS = 4500, REST_MS = 7500;
/** What the person asked for, or a loss limit: it stays until answered. */
const firm = (n: Nudge) => isOwn(n.id) || n.id === "limit";
/** After these buttons the companion also shows the place on the page that opens. */
const SHOWS: Partial<Record<NudgeAction, PlaceId>> = { plan: "plan", trades: "trades", quests: "quests", market: "news", account: "accounts" };

/**
 * The companion on every page of the app: the walking figure, one remark at a time, its window and the closed edge of it.
 * Mounted by the Shell only inside the app (never on sign-in, onboarding or for a visitor without a space).
 */
export function CompanionDock({ still = false }: { /** A page with a scene of its own: the figure stands in its corner and keeps its small talk to itself. */ still?: boolean }) {
  const { lang, focusMode, showToast } = useApp();
  const { gameState } = useGame();
  const pathname = usePathname() ?? "/";
  useCompanionCloudSync();
  const store = useCompanion();
  const { settings, state, desk, updateState, updateDesk, owner } = store;
  const [tab, setTab] = useState<CompanionTab | null>(null);
  const lastTab = useRef<CompanionTab>("now");
  const [bubble, setBubble] = useState<Nudge | null>(null);
  /** Its own words: a thought, or the offer to show the page around. */
  const [thought, setThought] = useState<{ text: string; offer?: string } | null>(null);
  /** The walk over places: which one of them is shown, and whether the figure is there. */
  const [guide, setGuide] = useState<{ ids: PlaceId[]; i: number; at: "way" | "here" | "missing" } | null>(null);
  const [flash, setFlash] = useState<CompanionMood | null>(null);
  const [awake, setAwake] = useState(false);
  const [hovered, setHovered] = useState(false);
  /** A remark waiting behind the dot on a phone. */
  const [hint, setHint] = useState<Nudge | null>(null);
  /** What the companion says in its window after a remark or a press. */
  const [opening, setOpening] = useState<Nudge | string | null>(null);
  const [resting, setResting] = useState(false);
  const facts = useCompanionFacts(settings.on || tab !== null, desk, owner);
  const day = useDayPlan(owner, facts?.now ?? Date.now());
  const [stage, setStage] = useState<DayStage | null>(null);
  const t = companionMessages(lang), w = windowMessages(lang);
  const quiet = focusMode || desk.timer?.kind === "focus";
  const onProfile = pathname === "/profile"; // there it stands next to the person's character
  const open = useCallback((next: CompanionTab | null) => { if (next) { lastTab.current = next; setBubble(null); setHint(null); setThought(null); setGuide(null); } setTab(next); }, []);
  const show = useCallback((ids: PlaceId[]) => { hush(); setBubble(null); setHint(null); setThought(null); setTab((now) => (now && settings.win.pin && !isPhone() ? now : null)); setGuide(ids.length ? { ids, i: 0, at: "way" } : null); }, [settings.win.pin]);

  useEffect(() => {
    const off = onCompanionAsk((what) => { if ("places" in what) return show(what.places); setOpening(null); open(what.tab); });
    return off;
  }, [open, show]);
  useEffect(() => {
    const timer = setTimeout(() => setAwake(true), FIRST_WORD_MS);
    return () => { clearTimeout(timer); hush(); };
  }, []);
  // another account: nothing of the previous one stays on the screen
  const shownFor = useRef(owner);
  useEffect(() => {
    if (shownFor.current === owner) return;
    shownFor.current = owner;
    setBubble(null);
    setHint(null);
    setThought(null);
    setGuide(null);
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

  const latest = useRef({ bubble, thought, guide, tab, settings, state, lang, name: gameState.name, facts });
  latest.current = { bubble, thought, guide, tab, settings, state, lang, name: gameState.name, facts };
  const busy = () => { const l = latest.current; return !!(l.bubble || l.guide || l.tab) || document.visibilityState === "hidden" || !!document.querySelector('[role="dialog"]'); };
  useEffect(() => {
    if (!awake || !facts || quiet || busy()) return;
    const l = latest.current;
    // after days away a calm word comes first; it counts as said, so soft reminders wait for their usual gap
    if (l.settings.on && l.settings.talks && !isPhone() && l.state.met && l.state.mute !== facts.day && isBack(l.state.last, facts.now) && updateState((s) => ({ ...s, last: facts.now }))) {
      setThought({ text: formatString(windowMessages(l.lang).back, { name: l.name }) });
      return react("talk", 3600);
    }
    const next = pickNudge(l.settings, l.state, facts);
    if (!next || !updateState((s) => markSaid(s, next, facts))) return; // unsaved memory would repeat the same words
    setThought(null);
    // on a phone a bubble covers the page: only what the person asked for, or a loss limit, opens one; the rest is a dot
    if (isPhone() && !firm(next)) return setHint(next);
    setHint(null);
    setBubble(next);
    react("talk", 3600);
    if (l.settings.aloud) speak(nudgeText(companionMessages(l.lang), next, l.settings, l.name), l.lang);
  }, [awake, facts, quiet, settings, updateState, react]);
  useEffect(() => { if (quiet) { setBubble(null); setHint(null); setThought(null); hush(); } }, [quiet]);
  useEffect(() => {
    if (!bubble || hovered || firm(bubble)) return;
    const timer = setTimeout(() => setBubble(null), SOFT_BUBBLE_MS);
    return () => clearTimeout(timer);
  }, [bubble, hovered]);
  useEffect(() => {
    if (!thought || hovered) return;
    const timer = setTimeout(() => setThought(null), thought.offer ? SOFT_BUBBLE_MS : THOUGHT_MS);
    return () => clearTimeout(timer);
  }, [thought, hovered]);

  // it answers to what has really happened: a closed day, a whole checklist, a recorded trade
  const seen = useRef<{ owner: string; pulse: Pulse } | null>(null), answer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(answer.current), []);
  useEffect(() => {
    const was = seen.current;
    seen.current = facts && { owner, pulse: facts.pulse };
    if (!facts || !was || was.owner !== owner || !awake) return;
    const id = reactionTo(was.pulse, facts.pulse, Date.now());
    if (!id) return;
    clearTimeout(answer.current);
    answer.current = setTimeout(() => {
      const l = latest.current, c = windowMessages(l.lang);
      react("done", 3200);
      if (!l.settings.talks || quiet || l.state.mute === facts.day || AppStorage.getActiveSpaceId() !== owner) return;
      const text = [formatString(c.react[id][COMPANION_MANNERS.indexOf(l.settings.manner)], { level: facts.pulse.level }), id === "closed" && facts.pulse.planDays > 1 && `${formatString(c.planDays, { n: facts.pulse.planDays })}.`].filter(Boolean).join(" ");
      if (l.tab) return setOpening(text);
      if (l.settings.on && !busy() && !isPhone()) setThought({ text }); // on a phone the figure is glad without covering the page
    }, ANSWER_MS);
  }, [facts, owner, awake, quiet, react]);

  // its own words: an offer to show a new page once, and a thought now and then. Never over the page of a phone.
  const part = partOf(pathname), spoken = useRef(-1);
  const thoughtNow = useCallback(() => {
    const c = windowMessages(latest.current.lang).chat, list = [...c.all, ...c[latest.current.settings.skin]];
    spoken.current = (spoken.current + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
    return list[spoken.current];
  }, []);
  const chats = settings.on && settings.chat && !still && awake && !quiet && !!facts && state.met && state.mute !== facts.day;
  useEffect(() => {
    if (!chats) return;
    const say = (next: { text: string; offer?: string }) => { if (busy() || latest.current.thought || isPhone()) return; setThought(next); react("talk", 3000); };
    const offer = setTimeout(() => {
      if (!part || latest.current.state.toured.includes(part) || busy() || isPhone()) return;
      if (updateState((s) => ({ ...s, toured: [...s.toured, part] }))) say({ text: windowMessages(latest.current.lang).guide.offer, offer: part });
    }, OFFER_MS);
    const talk = setInterval(() => say({ text: thoughtNow() }), GAIT[settings.lively].chat);
    return () => { clearTimeout(offer); clearInterval(talk); };
  }, [chats, part, settings.lively, react, updateState, thoughtNow]);

  // the person works with the page: soft words get out of the way
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!thought && (!bubble || firm(bubble))) return;
    const away = (e: Event) => { if (!dock.current?.contains(e.target as Node)) { setThought(null); setBubble((b) => (b && firm(b) ? b : null)); } };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [bubble, thought]);
  useEffect(() => {
    if (!guide) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setGuide(null); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [guide]);

  const act = (action: NudgeAction, nudge: Nudge) => {
    hush();
    const failed = () => showToast(t.look.failed), id = String(nudge.params.id);
    // success is said, and the remark closed, only after it was really saved
    if (action === "done" && facts && !updateState((s) => markDone(s, facts.day, id))) return failed();
    const from = String(nudge.params.day ?? facts?.day), more = moreMessages(lang);
    if (action === "tick" && facts && !updateDesk((d) => changeEntry(d, from, id, { done: true }))) return failed();
    if (action === "drop" && !updateDesk((d) => changeEntry(d, from, id, null))) return failed();
    if ((action === "move" || action === "moveall") && facts) {
      let n = 0;
      const to = action === "move" ? facts.day : addDaysToKey(facts.day, 1);
      const saved = updateDesk((d) => {
        n = 0;
        let next = d;
        for (const e of action === "move" ? [id] : unfinished(d, facts.day).map((x) => x.id)) { const moved = moveEntry(next, action === "move" ? from : facts.day, e, to); if (moved) { next = moved; n += 1; } }
        return next;
      });
      if (!saved) return failed();
      setBubble(null);
      return showToast(n ? formatString(more.brief.moved, { n }) : more.brief.full);
    }
    if (action === "off") {
      if (!store.update({ on: false })) return failed();
      updateState((s) => ({ ...s, met: true }));
      setBubble(null);
      setTab(null);
      return showToast(more.off.done);
    }
    if (action === "later" && !updateState((s) => ({ ...s, later: { ...s.later, [nudge.key]: Date.now() + LATER_MS } }))) return failed();
    if (action === "pause") {
      void day.write((p) => setDayStatus(p, "paused")).then((out) => {
        if (AppStorage.getActiveSpaceId() !== owner) return; // the answer belongs to the account that asked
        const m = dayMessages(lang);
        if (out !== "saved") return showToast(m[out]);
        setBubble(null);
        showToast(formatString(m.move.saved, { status: m.status.paused }));
      });
      return;
    }
    setBubble(null);
    if (action === "wrap") { setStage("post"); return open("day"); }
    if (action === "week") {
      updateState((s) => ({ ...s, later: { ...s.later, [nudge.key]: Date.now() + 7 * 86_400_000 } })); // seen: not again this week
      return open("week");
    }
    if (action === "gate" || action === "look" || action === "calendar" || action === "brief") return open(action);
    if (action === "drop") return;
    if (action === "panel") { setOpening(nudge); return open("now"); }
    if ((action === "done" || action === "tick") && facts) {
      react("done", 2400);
      return showToast(t.cheer[COMPANION_MANNERS.indexOf(settings.manner)]);
    }
    if (action === "later") return showToast(t.laterOk);
    const place = SHOWS[action]; // a link to a page: it goes there too and points at the right part
    show(place ? [place] : []);
  };

  const ready = !!facts;
  useEffect(() => {
    if (!ready) return;
    const key = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement | null, l = latest.current;
      // typing outside the window stays typing: on some keyboards these keys make a letter
      if (!isOpenKeys(e) || e.defaultPrevented || (at?.closest?.("input,textarea,select,[contenteditable='true']") && !at.closest("[data-companion]")) || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      if (l.tab) { setTab(null); setStage(null); } else { setOpening(null); open(lastTab.current); }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [ready, open]);

  if (!facts) return null;
  const mine = companionName(t, settings), wear = wearUnlocked(settings.wear, gameState.level) ? settings.wear : "none";
  const night = facts.minute >= 23 * 60 || facts.minute < 6 * 60;
  const place = guide?.ids[guide.i] ?? null, next = guide?.ids[guide.i + 1];
  const mood: CompanionMood = flash ?? (bubble ? bubble.mood : guide?.at === "here" ? "talk" : hint ? "wait" : quiet || (night && !settings.walk) ? "sleep" : "idle");
  /** All places of this part of the site; the one that is on the screen now goes first. */
  const tour = () => {
    const all = tourOf(part), first = all.find(isHere) ?? all.find((id) => findPlace(id));
    show(first ? [first, ...all.filter((id) => id !== first)] : all);
  };
  const step = () => setGuide((g) => (g ? { ...g, i: g.i + 1, at: "way" } : g));
  /** Another page or tab is opened by a link, so an unsaved form still asks first. */
  const nextButton = next && (isHere(next)
    ? <ChipButton strong onClick={step}>{w.guide.next}</ChipButton>
    : <Link href={PLACES[next].path} onClick={step} className={chip(true)}>{w.guide.next}</Link>);
  const said = place && guide && guide.at !== "way" ? guide.at === "missing" ? w.guide.missing : w.guide.places[place][1] : bubble ? nudgeText(t, bubble, settings, gameState.name) : thought?.text ?? null;
  const figure = settings.on && (guide !== null || (tab === null && !onProfile));
  const bubbleOn = said !== null && (tab === null || guide !== null) && (settings.on || guide !== null);
  return (
    <>
      <div className="contents" data-companion>
        {(settings.on || guide) && (figure || guide || bubbleOn || tab) && (!onProfile || guide || bubbleOn) && (
          <div className="contents" data-testid="companion-dock" ref={dock}>
            <Walker settings={settings} wear={wear} shown={figure || guide !== null} free={!still && !quiet && !bubble && !thought && !guide && !hint} mood={mood} resting={resting} lively={settings.lively} dot={!!hint} title={mine}
              label={`${t.open}: ${mine}${hint ? `. ${nudgeText(t, hint, settings, gameState.name)}` : ""}`} target={place} onTarget={(found) => setGuide((g) => (g ? { ...g, at: found ? "here" : "missing" } : g))}
              onOpen={() => { setOpening(hint ?? bubble); open(hint || bubble ? "now" : lastTab.current); }} onSpot={(spot) => { if (!store.update({ spot })) showToast(t.look.failed); }} bubbleKey={`${said}|${lang}`}
              bubble={bubbleOn && (
                <div role="status" style={accentStyle(settings.win.accent)} data-testid="companion-bubble" data-nudge={guide ? "guide" : bubble?.id ?? "thought"} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setHovered(true)} onBlur={() => setHovered(false)}
                  className="pointer-events-auto w-[290px] max-w-full rounded-2xl border border-vi/50 bg-[#0B0910]/95 p-3 text-[#F3F0F9] shadow-float backdrop-blur motion-safe:animate-[ayraFade_200ms_ease-out]">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 break-words text-sm">
                      <span className="mb-0.5 flex justify-between gap-2 text-[11px] font-semibold text-vi"><span>{place && guide?.at === "here" ? w.guide.places[place][0] : mine}</span>{guide && guide.ids.length > 1 && <span className="font-normal text-mu">{formatString(w.guide.of, { n: guide.i + 1, all: guide.ids.length })}</span>}</span>
                      {said}
                    </p>
                    <button type="button" onClick={() => { setBubble(null); setThought(null); setGuide(null); hush(); }} aria-label={t.closeBubble} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-sm text-mu hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi md:h-9 md:w-9"><X size={16} aria-hidden="true" /></button>
                  </div>
                  {guide ? <div className="mt-2 flex flex-wrap gap-1.5">{nextButton}<ChipButton strong={!next} onClick={() => setGuide(null)}>{next ? w.guide.stop : w.guide.got}</ChipButton></div>
                    : bubble ? <div className="mt-2"><NudgeActions nudge={bubble} t={t} onAction={act} /></div>
                      : thought?.offer && <div className="mt-2 flex flex-wrap gap-1.5"><ChipButton strong onClick={tour}>{w.guide.yes}</ChipButton><ChipButton onClick={() => setThought(null)}>{w.guide.no}</ChipButton></div>}
                </div>
              )}
            />
          </div>
        )}
      </div>
      {settings.on && tab === null && <ClosedEdge store={store} facts={facts} onOpen={() => { setOpening(null); open(lastTab.current); }} />}
      {tab && <CompanionPanel store={store} day={day} stage={stage} facts={facts} tab={tab} onTab={(next) => { setOpening(null); setStage(null); open(next); }} opening={typeof opening === "string" ? opening : opening && nudgeText(t, opening, settings, gameState.name)} onClose={() => { setTab(null); setStage(null); }} onAction={act} onPlaces={(ids) => (ids === "here" ? tour() : show(ids))} glad={flash === "done"} onTalk={() => setOpening(thoughtNow())} />}
      <AlarmBell store={store} onDone={() => react("done", 2600)} />
    </>
  );
}
