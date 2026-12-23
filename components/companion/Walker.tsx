"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { COMPANION_SIZES, type CompanionLively, type CompanionMood, type CompanionSettings } from "@/lib/companion/model";
import { findPlace, type PlaceId } from "@/lib/companion/places";
import { armTo, bodyAt, bubbleAt, FEET, flightMs, GAIT, overlap, pointAt, standBy, type Box, type Point } from "@/lib/companion/walk";
import { Companion } from "./Companion";
import styles from "./companion.module.css";
import { isPhone, reducedMotion as reduced, usePhone, useReducedMotion } from "./screen";

/** What a person presses: the figure never stands on it, and lets a press through when it walks past. */
const CONTROLS = 'a,button,input,select,textarea,summary,label,iframe,canvas,video,[role="tab"],[role="button"],[role="switch"],[role="slider"],[role="option"],[contenteditable="true"]';
const WORDS = "p,h1,h2,h3,h4,h5,li,td,th,dt,dd,time,output,img";
/** Cards of the page: their upper edge is a ground too. */
const GROUNDS = 'main .card, main section, main article, main [class*="rounded-2xl"], main [class*="rounded-xl"], main [class*="rounded-lg"]';
const covered = () => !!document.querySelector('[aria-modal="true"]') || document.body.style.overflow === "hidden";
const between = ([a, b]: readonly [number, number] | number[]) => a + Math.random() * (b - a);

interface Props {
  settings: CompanionSettings;
  wear: CompanionSettings["wear"];
  /** The figure itself is on the page (not in its window, not on the profile stage). */
  shown: boolean;
  /** May walk now: nothing to say, no focus, no window. */
  free: boolean;
  mood: CompanionMood;
  resting: boolean;
  label: string;
  title: string;
  dot: boolean;
  lively: CompanionLively;
  /** The place to walk to and point at. */
  target: PlaceId | null;
  onTarget: (found: boolean) => void;
  onOpen: () => void;
  onSpot: (spot: { x: number; y: number }) => void;
  bubble: React.ReactNode;
  /** Anything that changes the size of the words. */
  bubbleKey: string;
}

/** The figure on the pages: walks along the bottom and over the cards, goes around controls, can be carried, points at places. */
export function Walker({ settings, wear, shown, free, mood, resting, label, title, dot, lively, target, onTarget, onOpen, onSpot, bubble, bubbleKey }: Props) {
  const phone = usePhone(), calm = useReducedMotion();
  const w = phone ? (settings.size === "l" ? 72 : 56) : COMPANION_SIZES[settings.size], h = Math.round((w * 134) / 112);
  const root = useRef<HTMLDivElement>(null), words = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const at = useRef<Point>({ x: 0, y: 0 });
  const ground = useRef<HTMLElement | "floor" | "home">("home");
  const trip = useRef<{ id: number; stop: () => void } | null>(null);
  const held = useRef(false), dragged = useRef(false), box = useRef<Box | null>(null);
  const [pose, setPose] = useState<"walk" | "fly" | undefined>();
  const [left, setLeft] = useState(false);
  const [point, setPoint] = useState<number | undefined>();
  const [solid, setSolid] = useState(true);
  const [ringed, setRinged] = useState(false);
  const can = free && shown && settings.walk && !calm && target === null;
  const live = useRef({ can, w, h, phone, spot: settings.spot, lively, target, shown });
  live.current = { can, w, h, phone, spot: settings.spot, lively, target, shown };

  const floor = useCallback(() => {
    const nav = isPhone() ? document.querySelector('nav[class*="bottom-0"]')?.getBoundingClientRect() : null;
    return nav && nav.height ? nav.top - 4 : window.innerHeight - (isPhone() ? 64 : 10);
  }, []);
  const screen = useCallback((): Box => ({ left: 6, right: window.innerWidth - 6, top: 62, bottom: floor() }), [floor]);
  const clampX = (x: number) => Math.min(Math.max(x, live.current.w / 2 + 4), window.innerWidth - live.current.w / 2 - 4);
  const home = useCallback((): Point => {
    const { w, h, spot } = live.current, f = floor();
    if (spot) return { x: clampX(spot.x * window.innerWidth), y: Math.min(f, Math.max(h * FEET + 4, spot.y * window.innerHeight)) };
    const p = { x: window.innerWidth - w / 2 - (isPhone() ? 8 : 26), y: f }, edge = document.querySelector('[data-testid="companion-handle"]')?.getBoundingClientRect();
    if (edge?.width && overlap(bodyAt(p, { w, h }), edge)) p.x = edge.left - w / 2 - 6;
    return p;
  }, [floor]);

  const settleWords = useCallback(() => {
    const el = words.current, { w, h, shown } = live.current;
    if (!el) return;
    const p = shown ? at.current : { ...home(), y: floor() + h }; // on the profile only the words come, in the corner
    const r = el.getBoundingClientRect(), s = screen(), spot = bubbleAt(bodyAt(p, { w, h }), { w: r.width, h: r.height }, { ...s, top: 8 }, box.current);
    el.style.left = `${Math.round(spot.x)}px`;
    el.style.top = `${Math.round(spot.y)}px`;
  }, [home, floor, screen]);
  const put = useCallback((p: Point) => {
    at.current = p;
    const { w, h } = live.current;
    if (root.current) root.current.style.transform = `translate3d(${Math.round(p.x - w / 2)}px, ${Math.round(p.y - h * FEET)}px, 0)`;
  }, []);
  /** What is under the figure: a control makes the place unfit, words only make it worse. */
  const look = useCallback((p: Point): { control: boolean; words: number } => {
    const b = bodyAt(p, live.current);
    let count = 0;
    for (const kx of [0.08, 0.36, 0.64, 0.92]) for (const ky of [0.06, 0.28, 0.5, 0.72, 0.95]) {
      const under = document.elementsFromPoint?.(b.left + (b.right - b.left) * kx, b.top + (b.bottom - b.top) * ky).find((el) => !el.closest("[data-companion]"));
      if (under?.closest(CONTROLS)) return { control: true, words: 99 };
      if (under?.closest(WORDS)) count++;
    }
    return { control: false, words: count };
  }, []);

  /** At home it can always be pressed, as every fixed button; anywhere else it gives way to the page. */
  const settle = useCallback((p: Point) => { setPose(undefined); setSolid(ground.current === "home" || !look(p).control); settleWords(); }, [look, settleWords]);
  const stop = useCallback(() => { trip.current?.stop(); trip.current = null; }, []);
  const go = useCallback((to: Point, fly: boolean, done?: () => void) => {
    stop();
    const from = { ...at.current }, far = Math.hypot(to.x - from.x, to.y - from.y);
    if (far < 2 || reduced()) { put(to); settle(to); return done?.(); }
    const ms = fly ? flightMs(from, to) : (far / GAIT[live.current.lively].speed) * 1000;
    if (Math.abs(to.x - from.x) > 3) setLeft(to.x < from.x);
    setPose(fly ? "fly" : "walk");
    setSolid(false);
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const k = Math.min(1, (now - start) / ms);
      put(pointAt(from, to, k, fly));
      if (k < 1) { trip.current = { id: requestAnimationFrame(step), stop: cancel }; return; }
      trip.current = null;
      settle(to);
      done?.();
    };
    const cancel = () => { if (trip.current) cancelAnimationFrame(trip.current.id); setPose(undefined); };
    trip.current = { id: requestAnimationFrame(step), stop: cancel };
  }, [put, settle, stop]);
  const goHome = useCallback(() => { ground.current = "home"; go(home(), true); }, [go, home]);

  /** Where to next: along the ground it stands on, or to another one. */
  const wander = useCallback(() => {
    const main = document.querySelector("main")?.getBoundingClientRect(), s = screen(), { w, h } = live.current;
    if (!main) return;
    const from = Math.max(main.left, 0) + w / 2 + 4, to = Math.min(main.right, window.innerWidth) - w / 2 - 22, top = Math.max(main.top, s.top) + h * FEET;
    type Ground = { el: HTMLElement | "floor"; y: number; from: number; to: number };
    const cards = Array.from(document.querySelectorAll<HTMLElement>(GROUNDS)).slice(0, 160).flatMap((el): Ground[] => {
      const r = el.getBoundingClientRect();
      return r.width >= 220 && r.height >= 40 && r.top >= top && r.top <= s.bottom - 50 ? [{ el, y: r.top + 1, from: Math.max(from, r.left + w / 2), to: Math.min(to, r.right - w / 2) }] : [];
    });
    const all: Ground[] = [{ el: "floor", y: s.bottom, from, to }, ...cards], own = all.find((g) => g.el === ground.current);
    const tries: { g: Ground; p: Point; fly: boolean; bad: number }[] = [];
    for (let i = 0; i < 14; i++) {
      const g = own && Math.random() < 0.6 ? own : all[Math.floor(Math.random() * all.length)];
      const reach = g === own ? Math.min(420, g.to - g.from) : g.to - g.from, x = g === own ? Math.min(g.to, Math.max(g.from, at.current.x + (Math.random() * 2 - 1) * reach)) : g.from + Math.random() * reach;
      if (g.to <= g.from || (g === own && Math.abs(x - at.current.x) < 36)) continue;
      const p = { x, y: g.y }, seen = look(p);
      if (!seen.control) tries.push({ g, p, fly: g !== own, bad: seen.words });
    }
    // an emptier place is better, but not always the same one
    const least = Math.min(...tries.map((x) => x.bad)), good = tries.filter((x) => x.bad <= least + 1), best = good[Math.floor(Math.random() * good.length)];
    if (best) { ground.current = best.g.el; go(best.p, best.fly); } else if (look(at.current).control) goHome();
  }, [go, goHome, look, screen]);

  // the first place, and another size of the screen or of the figure
  const placed = useRef(false);
  useLayoutEffect(() => {
    const arrange = () => {
      if (live.current.target || held.current) return;
      stop();
      if (!placed.current || ground.current === "home" || !live.current.can) { ground.current = "home"; put(home()); }
      else { ground.current = "floor"; put({ x: clampX(at.current.x), y: floor() }); }
      placed.current = true;
      settle(at.current);
    };
    arrange();
    window.addEventListener("resize", arrange);
    return () => window.removeEventListener("resize", arrange);
  }, [w, h, settings.spot, put, home, floor, stop, settle]);
  useEffect(() => stop, [stop]);

  // walks and rests
  useEffect(() => {
    if (!can) {
      if (live.current.target || held.current || !shown) return;
      if (!settings.walk || calm || trip.current && ground.current === "home") goHome();
      else if (trip.current) { stop(); if (ground.current === "floor") put({ x: at.current.x, y: floor() }); settle(at.current); }
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const plan = () => { timer = setTimeout(() => { if (!trip.current && !held.current && !covered() && document.visibilityState === "visible" && !root.current?.querySelector(":focus-visible")) wander(); plan(); }, between(GAIT[lively].rest)); };
    plan();
    return () => clearTimeout(timer);
  }, [can, lively, settings.walk, calm, shown, wander, goHome, stop, put, floor, settle]);

  // stands: the page may move under it
  useEffect(() => {
    if (!shown) return;
    const follow = () => {
      if (trip.current || held.current || live.current.target) return;
      const el = ground.current;
      if (el === "home" && !live.current.can) return;
      if (typeof el !== "string") {
        const top = el.isConnected ? el.getBoundingClientRect().top + 1 : -1, s = screen();
        if (top < s.top + live.current.h * 0.5 || top > s.bottom) { ground.current = "floor"; return go({ x: at.current.x, y: s.bottom }, true); }
        if (Math.abs(top - at.current.y) > 0.5) { put({ x: at.current.x, y: top }); settleWords(); }
      }
      const free = !look(at.current).control;
      setSolid(free || el === "home");
      if (!free && !covered()) { if (live.current.can) wander(); else goHome(); }
    };
    let asked = 0;
    const scroll = () => { asked ||= requestAnimationFrame(() => { asked = 0; follow(); }); };
    const timer = setInterval(() => { if (document.visibilityState === "visible" && !covered()) follow(); }, 1000);
    document.addEventListener("scroll", scroll, { capture: true, passive: true });
    return () => { clearInterval(timer); cancelAnimationFrame(asked); document.removeEventListener("scroll", scroll, true); };
  }, [shown, go, goHome, look, put, screen, settleWords, wander]);

  // the pointer comes close while it walks over an empty place: it stops and can be pressed or carried
  useEffect(() => {
    if (pose !== "walk" || target) return;
    const near = (e: PointerEvent) => {
      const b = bodyAt(at.current, live.current);
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom || document.elementFromPoint(e.clientX, e.clientY)?.closest(CONTROLS)) return;
      stop();
      setSolid(true);
    };
    document.addEventListener("pointermove", near, { passive: true });
    return () => document.removeEventListener("pointermove", near);
  }, [pose, target, stop]);

  // shows a place: waits for it, brings it to the screen, comes and points
  const told = useRef(onTarget);
  told.current = onTarget;
  useEffect(() => {
    if (!target) return;
    let over = false, said = false, el: HTMLElement | null = null, again: ReturnType<typeof setTimeout> | undefined;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const visible = (): Box | null => {
      if (!el?.isConnected) return null;
      const r = el.getBoundingClientRect(), s = screen();
      const b = { left: Math.max(r.left, 4), right: Math.min(r.right, window.innerWidth - 4), top: Math.max(r.top, el.closest("main") ? 58 : 4), bottom: Math.min(r.bottom, s.bottom) };
      return b.right - b.left > 8 && b.bottom - b.top > 8 ? b : null;
    };
    const draw = () => {
      const b = visible();
      box.current = b;
      setRinged(!!b);
      if (b && frame.current) Object.assign(frame.current.style, { left: `${b.left - 5}px`, top: `${b.top - 5}px`, width: `${b.right - b.left + 10}px`, height: `${b.bottom - b.top + 10}px` });
      return b;
    };
    const come = () => {
      const b = draw();
      if (!b) return;
      const size = { w: live.current.w, h: live.current.h }, { at: spot, aim } = standBy(b, size, screen());
      setPoint(undefined);
      go(spot, true, () => {
        if (over) return;
        const arm = armTo(spot, aim, size);
        setLeft(arm.left);
        setPoint(arm.angle);
        if (!said) { said = true; told.current(true); }
      });
    };
    const move = () => { draw(); clearTimeout(again); again = setTimeout(() => !over && come(), 220); };
    void (async () => {
      for (let i = 0; i < 40 && !over && !(el = findPlace(target, i < 18)); i++) await wait(150);
      if (over) return;
      if (!el) return told.current(false);
      const r = el.getBoundingClientRect();
      if (el.closest("main") && (r.top < 90 || r.bottom > floor() - 30)) el.scrollIntoView({ block: isPhone() || r.height > window.innerHeight * 0.6 ? "start" : "center", behavior: reduced() ? "auto" : "smooth" });
      for (let i = 0, last = NaN; i < 14 && !over; i++) { await wait(90); const top = el.getBoundingClientRect().top; if (Math.abs(top - last) < 1) break; last = top; }
      if (over) return;
      if (!visible()) return told.current(false);
      come();
      document.addEventListener("scroll", move, { capture: true, passive: true });
      window.addEventListener("resize", move);
    })();
    return () => {
      over = true;
      clearTimeout(again);
      document.removeEventListener("scroll", move, true);
      window.removeEventListener("resize", move);
      box.current = null;
      setRinged(false);
      setPoint(undefined);
      ground.current = "floor";
      if (live.current.shown) go({ x: clampX(at.current.x), y: floor() }, true);
    };
  }, [target, go, floor, screen]);

  useLayoutEffect(settleWords, [settleWords, bubbleKey, shown]);

  // carried by the person
  const grab = (e: React.PointerEvent) => {
    if (e.button !== 0 || target) return;
    const from = { x: e.clientX, y: e.clientY }, start = { ...at.current };
    dragged.current = false;
    const move = (m: PointerEvent) => {
      if (!dragged.current && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 6) return;
      if (!dragged.current) { dragged.current = held.current = true; stop(); setPose("fly"); }
      put({ x: clampX(start.x + m.clientX - from.x), y: Math.min(floor(), Math.max(live.current.h * FEET + 4, start.y + m.clientY - from.y)) });
      settleWords();
    };
    const drop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      if (!held.current) return;
      held.current = false;
      setPose(undefined);
      const { x, y } = at.current;
      if (!settings.walk || calm) { ground.current = "home"; setSolid(true); return onSpot({ x: x / window.innerWidth, y: y / window.innerHeight }); }
      // falls on the nearest card below, or down to the floor
      const s = screen();
      const cards = Array.from(document.querySelectorAll<HTMLElement>(GROUNDS)).slice(0, 160).map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width >= 220 && r.left <= x && r.right >= x && r.top >= y - 6 && r.top <= s.bottom - 50).sort((a, b) => a.r.top - b.r.top);
      const next = cards[0];
      ground.current = next?.el ?? "floor";
      go({ x, y: next ? next.r.top + 1 : s.bottom }, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  };

  return (
    <>
      <div ref={frame} aria-hidden="true" data-testid="companion-target" className={cn("pointer-events-none fixed z-[34] rounded-2xl border-2 border-vi", styles.target, !ringed && "hidden")} />
      <div ref={root} data-pose={pose ?? (point === undefined ? "stand" : "point")} data-testid="companion-walker" className={cn("pointer-events-none fixed left-0 top-0 z-[35]", !shown && "invisible")} style={{ width: w, height: h }}>
        {shown && (
          <button type="button" onPointerDown={grab} onClick={() => { if (!dragged.current) onOpen(); }} aria-haspopup="dialog" aria-label={label} title={title} data-testid="companion-open" style={{ width: w, touchAction: "none" }}
            className={cn(styles.dock, "rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi", solid && !target && "pointer-events-auto cursor-pointer")}>
            <span className="block" style={{ transform: left ? "scaleX(-1)" : undefined }}>
              <Companion skin={settings.skin} color={settings.color} wear={wear} mood={mood} pose={pose} point={point} rest={resting && !pose && mood !== "talk" && mood !== "done"} className="h-auto w-full" />
            </span>
            {dot && <span aria-hidden="true" className="absolute right-0 top-1 h-3.5 w-3.5 rounded-full border-2 border-ink bg-vi" data-testid="companion-dot" />}
          </button>
        )}
      </div>
      {bubble && <div ref={words} className="pointer-events-none fixed left-0 top-0 z-[36] w-max max-w-[calc(100vw-16px)]">{bubble}</div>}
    </>
  );
}
