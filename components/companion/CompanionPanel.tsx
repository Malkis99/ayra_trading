"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, CalendarDays, CandlestickChart, Footprints, MapPin, Pin, Pointer, Settings, Sun, Wrench, X, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { xpForNextLevel } from "@/lib/game";
import { formatString } from "@/lib/i18n";
import { ACCENTS, PAGES, TEXT_ZOOM, wearUnlocked, WINDOW_HEIGHT, WINDOW_WIDTH, type CompanionMood, type Edge, type Page, type Ring } from "@/lib/companion/model";
import { companionMessages } from "@/lib/companion/messages";
import { spanText, windowMessages, type WindowMessages } from "@/lib/companion/window-messages";
import type { Nudge, NudgeAction } from "@/lib/companion/nudges";
import type { PlaceId } from "@/lib/companion/places";
import type { CompanionStore } from "@/lib/companion/use-companion";
import type { CompanionFacts } from "@/lib/companion/use-facts";
import { moreMessages } from "@/lib/companion/more-messages";
import { insightMessages } from "@/lib/companion/insight-messages";
import { dayMessages } from "@/lib/journal/day-messages";
import type { DayPlanStore } from "@/lib/journal/use-day-plan";
import { CalendarPage } from "./CalendarPage";
import { DayPage, type DayStage } from "./DayPage";
import { Companion } from "./Companion";
import { DiaryPage } from "./DiaryPage";
import { WeekPage } from "./WeekPage";
import { BreathTool, ReserveTool } from "./ExtraTools";
import { GateTab } from "./GateTab";
import { BriefPage } from "./BriefPage";
import { MinePage } from "./MinePage";
import { GuidePage } from "./GuidePage";
import { MarketPage } from "./MarketPage";
import { companionName } from "./NudgeParts";
import { Gauge, IconButton, ring, type PageProps } from "./parts";
import { usePageLock } from "./screen-lock";
import { alongAt, edgeOf, nearestEdge, usePhone } from "./screen";
import { SettingsPages } from "./SettingsPages";
import { NowTab, RemindersTab } from "./TodayPages";
import { AlarmTool, CalcTool, FocusTool, RiskTool, ToolsPage } from "./ToolPages";
import styles from "./companion.module.css";
import { BEHIND, isSetting, isTool, type CompanionTab, type ToolTab } from "./ui-event";

const ICONS: Record<Page, LucideIcon> = { now: Sun, market: CandlestickChart, diary: BookOpen, calendar: CalendarDays, tools: Wrench, guide: MapPin };
type Gauges = { id: Ring; value: number; text: string; label: string; tone?: "vi" | "success" | "danger" | "mu" }[];

/** The four rings of the window: the level, quests, the day's loss limit (or trades) and the session. */
export function useGauges(facts: CompanionFacts, w: WindowMessages, sessions: Record<string, string>, hide: readonly string[]): Gauges {
  const { gameState } = useGame();
  const open = facts.openSessions[0], left = open ? open.end - facts.now : 0, span = open?.start ? open.end - open.start : 0;
  const all: Gauges = [
    { id: "level", value: gameState.xp / xpForNextLevel(gameState.level), text: String(gameState.level), label: w.rings.level },
    { id: "quests", value: facts.questsTotal ? facts.questsDone / facts.questsTotal : 0, text: facts.rest ? "–" : `${facts.questsDone}/${facts.questsTotal}`, label: facts.rest ? w.rings.rest : w.rings.quests, tone: facts.questsTotal > 0 && facts.questsDone >= facts.questsTotal ? "success" : "vi" },
    facts.limitPct !== null ? { id: "limit", value: Math.min(1, facts.limitPct / 100), text: `${Math.round(facts.limitPct)}%`, label: w.rings.limit, tone: facts.limitPct >= 80 ? "danger" : facts.limitPct >= 50 ? "vi" : "success" } : { id: "limit", value: 0, text: String(facts.tradesToday), label: w.rings.trades, tone: "mu" },
    open ? { id: "session", value: span ? left / span : 1, text: left >= 3_600_000 ? formatString(w.time.h, { n: Math.round(left / 3_600_000) }) : spanText(w, left), label: sessions[open.id], tone: "success" } : { id: "session", value: 0, text: "–", label: w.rings.closed, tone: "mu" },
  ];
  return all.filter((g) => !hide.includes(g.id));
}

/** Colours of the person's choice for everything inside. */
export const accentStyle = (accent: keyof typeof ACCENTS) => ({ "--c-vi": ACCENTS[accent][0], "--c-pri": ACCENTS[accent][1] }) as React.CSSProperties;
/** The box moves by the free room along its edge, so 0 and 1 always touch the ends. */
const placeStyle = (edge: Edge, along: number): React.CSSProperties => (edge === "left" || edge === "right" ? { top: `${along * 100}%`, transform: `translateY(${-along * 100}%)` } : { left: `${along * 100}%`, transform: `translateX(${-along * 100}%)` });

/** Drags a box along the edges of the screen; the place is kept when it is dropped. */
export function useEdgeDrag(store: CompanionStore, box: React.RefObject<HTMLElement>, phone: boolean) {
  const { showToast, lang } = useApp();
  const win = store.settings.win;
  const [live, setLive] = useState<{ edge: Edge; along: number } | null>(null);
  const moved = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (phone || e.button !== 0 || !box.current) return;
    const r = box.current.getBoundingClientRect(), grab = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }, from = { x: e.clientX, y: e.clientY };
    let at = { edge: win.edge, along: win.along };
    moved.current = false;
    const move = (m: PointerEvent) => {
      if (!moved.current && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 6) return;
      moved.current = true;
      const size = box.current?.getBoundingClientRect();
      if (!size) return;
      const edge = nearestEdge(m.clientX, m.clientY, window.innerWidth, window.innerHeight, at.edge), side = edge === "left" || edge === "right";
      at = { edge, along: side ? alongAt(m.clientY, grab.y, size.height, window.innerHeight) : alongAt(m.clientX, grab.x, size.width, window.innerWidth) };
      setLive(at);
    };
    const drop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      if (moved.current && !store.updateWindow(at)) showToast(companionMessages(lang).look.failed);
      setLive(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  };
  const edge = live?.edge ?? edgeOf(win, phone), along = live?.along ?? win.along;
  return { edge, moving: live !== null, moved, onPointerDown, style: phone ? undefined : placeStyle(edge, along) };
}

/** A finger on the head of the phone sheet pulls it away; let go early, it comes back. `way`: 1 is down, -1 is up. */
function useSheetPull(way: 1 | -1, onAway: () => void) {
  const [pull, setPull] = useState(0);
  const away = useRef(onAway);
  away.current = onAway;
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const from = e.clientY, at = e.timeStamp;
    let by = 0;
    const move = (m: PointerEvent) => { by = Math.max(0, (m.clientY - from) * way); setPull(by > 6 ? by * way : 0); };
    const end = (m: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setPull(0);
      // far enough, or a quick flick
      if (m.type === "pointerup" && (by > 90 || (by > 36 && by / Math.max(1, m.timeStamp - at) > 0.5))) away.current();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  return { pull, onPointerDown };
}

interface PanelProps {
  store: CompanionStore;
  day: DayPlanStore;
  /** The stage of the day a remark leads to. */
  stage: DayStage | null;
  facts: CompanionFacts;
  tab: CompanionTab;
  /** What it says in the head: a remark that was opened, or a thought. */
  opening: string | null;
  onTab: (t: CompanionTab) => void;
  onClose: () => void;
  onAction: (a: NudgeAction, n: Nudge) => void;
  onPlaces: (ids: PlaceId[] | "here") => void;
  /** Something good has just happened. */
  glad?: boolean;
  /** The person pressed the character: it says something. */
  onTalk?: () => void;
}

/**
 * The companion's window: an island at the edge of the screen, as in AYRA Monitor. The page behind stays in use; the
 * person moves the window to any edge, pins it and chooses its colour, size and contents.
 */
export function CompanionPanel({ store, day, stage, facts, tab, opening, onTab, onClose, onAction, onPlaces, glad, onTalk }: PanelProps) {
  const { lang, showToast } = useApp();
  const { gameState } = useGame();
  const t = companionMessages(lang), w = windowMessages(lang), { settings } = store, win = settings.win;
  const phone = usePhone(), pinned = win.pin && !phone;
  const box = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null);
  const drag = useEdgeDrag(store, box, phone), root = useRef<HTMLDivElement>(null), sheet = useSheetPull(drag.edge === "top" ? -1 : 1, onClose);
  usePageLock(root, phone);
  const gauges = useGauges(facts, w, t.sessions, win.hide);
  const [fits, setFits] = useState<boolean | null>(null);
  const [talking, setTalking] = useState(true);
  useEffect(() => { setTalking(true); const x = setTimeout(() => setTalking(false), 2600); return () => clearTimeout(x); }, [opening]);
  // every page keeps its own place of reading while the window is open; a remark leads to the start of a page
  const places = useRef(new Map<CompanionTab, number>()), [more, setMore] = useState(false);
  const look = useCallback(() => { const el = body.current; if (el) setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 8); }, []);
  useLayoutEffect(() => { if (body.current) body.current.scrollTop = stage ? 0 : places.current.get(tab) ?? 0; look(); }, [tab, stage, look]);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined" || !body.current) return;
    const watch = new ResizeObserver(look);
    watch.observe(body.current);
    if (body.current.firstElementChild) watch.observe(body.current.firstElementChild);
    return () => watch.disconnect();
  }, [look]);

  // the keyboard starts inside the window and goes back to where it came from
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, el = box.current;
    el?.focus({ preventScroll: true });
    return () => { if (!document.activeElement || document.activeElement === document.body || el?.contains(document.activeElement)) before?.focus?.({ preventScroll: true }); };
  }, []);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const above = '[class*="z-[120]"],[aria-modal="true"]'; // lists and dialogs opened over the window
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(above)) close.current(); };
    const away = (e: Event) => {
      const at = e.target as Element | null;
      if (!pinned && at?.closest && !box.current?.contains(at) && !at.closest(`${above},[data-companion]`)) close.current();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", away, true); };
  }, [pinned]);

  const leave = useCallback(() => { if (!pinned) close.current(); }, [pinned]);
  const hour = Math.floor(facts.minute / 60), hello = t.now.hello[hour < 5 ? 3 : hour < 12 ? 0 : hour < 18 ? 1 : 2];
  const mood: CompanionMood = glad ? "done" : tab === "gate" ? (fits ? "done" : "think") : talking ? "talk" : "idle";
  const pages = PAGES.filter((id) => !win.hide.includes(id)), page: Page | null = isTool(tab) ? "tools" : isSetting(tab) ? null : BEHIND[tab] ?? (tab as Page);
  const titles: Partial<Record<CompanionTab, string>> = { day: dayMessages(lang).title, week: insightMessages(lang).title, brief: moreMessages(lang).brief.title, mine: moreMessages(lang).mine.title };
  const props: PageProps = { t, w, store, facts, go: onTab, leave, show: (id) => onPlaces([id]) };
  const set = (ok: boolean) => { if (!ok) showToast(t.look.failed); };
  const arrows = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = pages[(pages.indexOf(page ?? pages[0]) + step + pages.length) % pages.length];
    onTab(next);
    box.current?.querySelector<HTMLElement>(`#companion-tab-${next}`)?.focus();
  };
  return (
    <div ref={root} className="contents" data-companion>
    {phone && <button type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} className={styles.shade} data-testid="companion-shade" />}
    <div className={cn(styles.frame, styles[drag.edge])} data-testid="companion-frame" data-edge={drag.edge} data-companion>
      <section ref={box} role="dialog" aria-labelledby="companion-window-name" tabIndex={-1} data-testid="companion-panel" style={{ ...accentStyle(win.accent), ...drag.style, width: phone ? "100%" : `min(calc(100vw - 28px), ${WINDOW_WIDTH[win.width]}px)`, height: phone ? "84dvh" : `min(${WINDOW_HEIGHT[win.height]}px, calc(100dvh - 28px))`, ...(phone && { margin: "0 -14px", width: "100vw", flexShrink: 0, ...(sheet.pull !== 0 && { transform: `translateY(${sheet.pull}px)`, transition: "none" }) }) }}
        className={cn(styles.island, styles.open, win.glass && styles.glass, drag.moving && styles.moving, phone && "transition-transform duration-200", "focus:outline-none")}>
        <span aria-hidden="true" className={styles.ear} />
        {phone && drag.edge !== "top" && <span aria-hidden="true" title={moreMessages(lang).sheet} onPointerDown={sheet.onPointerDown} className={cn(styles.sheet, "flex h-5 shrink-0 items-center justify-center")} data-testid="companion-grip"><i className="h-1 w-10 rounded-full bg-edge" /></span>}
        <header onPointerDown={(e) => { if ((e.target as Element).closest("button")) return; if (phone) sheet.onPointerDown(e); else drag.onPointerDown(e); }} title={phone ? undefined : w.head.move} className={cn("flex shrink-0 gap-3 px-3.5 pb-2", phone ? cn("pt-1", styles.sheet) : cn("pt-3", styles.grab))} data-testid="companion-head">
          <button type="button" onClick={onTalk} aria-label={`${w.head.tickle}: ${companionName(t, settings)}`} className={cn("w-[68px] shrink-0 self-center rounded-2xl transition-transform motion-safe:hover:scale-105 md:w-[84px]", ring)}>
            <Companion skin={settings.skin} color={settings.color} wear={wearUnlocked(settings.wear, gameState.level) ? settings.wear : "none"} mood={mood} className="h-auto w-full" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-end">
              <h2 id="companion-window-name" className="min-w-0 flex-1 truncate text-xs font-semibold text-vi">{companionName(t, settings)}</h2>
              <IconButton label={w.head.show} onClick={() => onPlaces("here")} data-testid="companion-show"><Pointer size={16} aria-hidden="true" /></IconButton>
              <IconButton label={w.head.walk} on={settings.walk} onClick={() => set(store.update({ walk: !settings.walk }))} data-testid="companion-walk"><Footprints size={16} aria-hidden="true" /></IconButton>
              <IconButton label={w.head.settings} on={isSetting(tab)} onClick={() => onTab(isSetting(tab) ? pages[0] : "look")} data-testid="companion-settings-open"><Settings size={16} aria-hidden="true" /></IconButton>
              {!phone && <IconButton label={w.head.pin} on={win.pin} onClick={() => set(store.updateWindow({ pin: !win.pin }))} data-testid="companion-pin"><Pin size={16} aria-hidden="true" /></IconButton>}
              <IconButton label={t.close} onClick={onClose}><X size={17} aria-hidden="true" /></IconButton>
            </div>
            <p className="min-h-[2.75em] break-words font-semibold leading-snug" aria-live="polite">{tab === "look" ? t.about[settings.skin] : opening ?? formatString(hello, { name: gameState.name })}</p>
            {gauges.length > 0 && <ul className="mt-2 flex gap-3 md:gap-5" data-testid="companion-rings">{gauges.map((g) => <li key={g.id} className="w-[52px]" data-ring={g.id}><Gauge value={g.value} text={g.text} label={g.label} tone={g.tone} /></li>)}</ul>}
          </div>
        </header>
        <div role="tablist" aria-label={t.tabs.label} onKeyDown={arrows} className="flex shrink-0 gap-1.5 px-3 pb-2.5 pt-1">
          {pages.map((id) => {
            const Icon = ICONS[id], on = page === id;
            return (
              <button key={id} type="button" role="tab" id={`companion-tab-${id}`} aria-selected={on} aria-controls={on ? `companion-panel-${id}` : undefined} aria-label={w.pages[id]} title={w.pages[id]} tabIndex={on || (!page && id === pages[0]) ? 0 : -1} onClick={() => (tab === id ? body.current?.scrollTo?.({ top: 0 }) : onTab(id))}
                className={cn("flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-semibold transition-colors md:h-8", ring, on ? "bg-pri text-white" : "flex-1 bg-s1 text-mu hover:bg-s2 hover:text-tx md:max-w-[40px]")}>
                <Icon size={16} className="shrink-0" aria-hidden="true" />{on && <span className="truncate">{w.pages[id]}</span>}
              </button>
            );
          })}
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={body} onScroll={(e) => { places.current.set(tab, e.currentTarget.scrollTop); look(); }} data-testid="companion-body" className={cn(styles.scroll, "min-h-0 flex-1 pb-3.5 pl-3 pr-3 md:pr-1.5")}>
          <div role={page ? "tabpanel" : undefined} id={page ? `companion-panel-${page}` : undefined} aria-labelledby={page ? `companion-tab-${page}` : undefined} style={{ zoom: TEXT_ZOOM[win.text] }} data-tab={tab}>
            {(isTool(tab) || BEHIND[tab]) && <button type="button" onClick={() => onTab(BEHIND[tab] ?? "tools")} className={cn("mb-2 flex min-h-[44px] items-center gap-2 rounded-sm pr-2 font-semibold md:min-h-[30px]", ring)}><ArrowLeft size={16} className="text-mu" aria-label={w.head.back} />{titles[tab] ?? w.tools.names[tab as ToolTab]}</button>}
            {tab === "now" && <NowTab t={t} w={w} store={store} facts={facts} onAction={onAction} onClose={leave} day={day} onDay={() => onTab("day")} go={onTab} show={(id) => onPlaces([id])} />}
            {tab === "brief" && <BriefPage {...props} day={day} />}
            {tab === "mine" && <MinePage {...props} />}
            {tab === "day" && <DayPage key={`${store.owner}|${day.date}`} {...props} day={day} asked={stage} />}
            {tab === "market" && <MarketPage {...props} />}
            {tab === "diary" && <DiaryPage {...props} />}
            {tab === "week" && <WeekPage key={store.owner} {...props} day={day} />}
            {tab === "calendar" && <CalendarPage {...props} />}
            {tab === "tools" && <ToolsPage {...props} />}
            {tab === "guide" && <GuidePage {...props} tour={() => onPlaces("here")} />}
            {tab === "gate" && <GateTab t={t} owner={store.owner} facts={facts} onClose={leave} onResult={setFits} />}
            {tab === "risk" && <RiskTool {...props} />}
            {tab === "calc" && <CalcTool {...props} />}
            {tab === "alarm" && <AlarmTool {...props} />}
            {tab === "focus" && <FocusTool {...props} />}
            {tab === "reminders" && <RemindersTab t={t} store={store} facts={facts} />}
            {tab === "reserve" && <ReserveTool {...props} />}
            {tab === "breath" && <BreathTool {...props} />}
            {isSetting(tab) && <SettingsPages {...props} tab={tab} />}
          </div>
        </div>
        <span aria-hidden="true" className={styles.more} style={{ opacity: more ? 1 : 0 }} data-testid="companion-more" data-on={more} />
        </div>
        <span aria-hidden="true" className={styles.ear} />
      </section>
    </div>
    </div>
  );
}

/** What stays at the edge while the window is closed: a narrow handle, or a strip with the rings. */
export function ClosedEdge({ store, facts, onOpen }: { store: CompanionStore; facts: CompanionFacts; onOpen: () => void }) {
  const { lang } = useApp();
  const t = companionMessages(lang), w = windowMessages(lang), win = store.settings.win;
  const box = useRef<HTMLButtonElement>(null);
  const drag = useEdgeDrag(store, box, false);
  const gauges = useGauges(facts, w, t.sessions, win.hide), side = drag.edge === "left" || drag.edge === "right", strip = win.closed === "strip" && gauges.length > 0;
  if (win.closed === "none") return null;
  return (
    <div className={cn(styles.frame, styles[drag.edge], styles.closed)} data-companion>
      <button ref={box} type="button" onPointerDown={drag.onPointerDown} onClick={() => { if (!drag.moved.current) onOpen(); }} aria-haspopup="dialog" aria-label={w.handle} title={w.handle} data-testid="companion-handle" data-edge={drag.edge}
        style={{ ...accentStyle(win.accent), ...drag.style, borderRadius: side ? (drag.edge === "right" ? "14px 0 0 14px" : "0 14px 14px 0") : drag.edge === "top" ? "0 0 14px 14px" : "14px 14px 0 0" }}
        className={cn(styles.island, styles.grab, drag.moving && styles.moving, ring, "items-center justify-center transition-[filter] hover:brightness-150", !side && "!flex-row", strip ? (side ? "gap-2 px-1.5 py-3" : "gap-3 px-3 py-1.5") : side ? "h-24 w-[18px]" : "h-[18px] w-24")}>
        {strip ? gauges.map((g) => <Gauge key={g.id} value={g.value} text={g.text} tone={g.tone} size={38} />) : <span aria-hidden="true" className={cn("rounded-full bg-vi", side ? "h-9 w-1" : "h-1 w-9")} />}
      </button>
    </div>
  );
}
