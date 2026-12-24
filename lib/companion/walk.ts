import type { CompanionLively } from "./model";

/** Geometry of the walks. Points are the feet of the figure, in pixels of the screen; no DOM here. */
export interface Point { x: number; y: number }
export interface Box { left: number; top: number; right: number; bottom: number }
export interface Size { w: number; h: number }
/** Where the ground is inside the drawing: the feet stand at 97 % of its height. */
export const FEET = 130 / 134;
export const bodyAt = (p: Point, s: Size): Box => ({ left: p.x - s.w / 2, right: p.x + s.w / 2, top: p.y - s.h * FEET, bottom: p.y + s.h * (1 - FEET) });
export const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const clamp = (v: number, from: number, to: number) => Math.min(Math.max(v, from), Math.max(from, to));

/** Pixels a second, and the rest between two walks in ms. */
export const GAIT: Record<CompanionLively, { speed: number; rest: [number, number]; chat: number }> = {
  calm: { speed: 44, rest: [14_000, 36_000], chat: 14 * 60_000 }, normal: { speed: 62, rest: [5000, 14_000], chat: 9 * 60_000 }, lively: { speed: 90, rest: [1500, 5000], chat: 5 * 60_000 },
};
export const flightMs = (a: Point, b: Point) => clamp(Math.hypot(b.x - a.x, b.y - a.y) * 1.5, 420, 1200);
/** On the way at the share `k`: a straight step on the ground, an arc in the air. */
export function pointAt(a: Point, b: Point, k: number, fly: boolean): Point {
  if (!fly) return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  const s = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s - Math.sin(Math.PI * k) * Math.min(90, 26 + Math.abs(b.x - a.x) * 0.12) };
}

/** Where to stand to point at a place: beside it when there is room, then under or over it, else in its corner. */
export function standBy(target: Box, s: Size, screen: Box): { at: Point; aim: Point } {
  const up = s.h * FEET, mid = target.top + Math.min((target.bottom - target.top) / 2, 90);
  const feet = clamp(mid + up * 0.45, screen.top + up, screen.bottom);
  const fits = (p: Point) => { const b = bodyAt(p, s); return b.left >= screen.left && b.right <= screen.right && p.y - up >= screen.top - 0.5 && p.y <= screen.bottom + 0.5; };
  const gap = s.w * 0.92, along = clamp(target.left + Math.min((target.right - target.left) / 2, 180), screen.left + s.w / 2, screen.right - s.w / 2);
  const spots: Point[] = [{ x: target.right + gap, y: feet }, { x: target.left - gap, y: feet }, { x: along, y: target.bottom + up + 24 }, { x: along, y: target.top - 22 }];
  const at = spots.find(fits) ?? { x: clamp(target.right - s.w * 0.6, screen.left + s.w / 2, screen.right - s.w / 2), y: clamp(target.bottom - 8, screen.top + up, screen.bottom) };
  const inset = (from: number, to: number, v: number) => clamp(v, Math.min(from + 10, (from + to) / 2), Math.max(to - 10, (from + to) / 2));
  return { at, aim: { x: inset(target.left, target.right, at.x), y: inset(target.top, Math.min(target.bottom, target.top + 180), at.y - up * 0.6) } };
}
/** The turn of the pointing arm, for a figure that faces right (or is mirrored when `left`). */
export function armTo(at: Point, aim: Point, s: Size): { left: boolean; angle: number } {
  const left = aim.x < at.x, shoulder = { x: at.x + (left ? -1 : 1) * s.w * 0.16, y: at.y - s.h * FEET * 0.34 };
  return { left, angle: Math.round(clamp((Math.atan2(aim.y - shoulder.y, Math.max(2, Math.abs(aim.x - shoulder.x))) * 180) / Math.PI, -86, 86)) };
}
/** The first place around the figure where the words fit and do not hide what is shown. */
export function bubbleAt(body: Box, b: Size, screen: Box, keep: Box | null): Point {
  const x = clamp((body.left + body.right) / 2 - b.w / 2, screen.left, screen.right - b.w), low = clamp(body.bottom - b.h, screen.top, screen.bottom - b.h), m = 8;
  const spots: Point[] = [{ x, y: body.top - b.h - m }, { x: body.left - b.w - m, y: low }, { x: body.right + m, y: low }, { x, y: body.bottom + m }];
  const boxOf = (p: Point): Box => ({ left: p.x, top: p.y, right: p.x + b.w, bottom: p.y + b.h });
  const inside = spots.filter((p) => { const r = boxOf(p); return r.left >= screen.left && r.right <= screen.right && r.top >= screen.top && r.bottom <= screen.bottom; });
  // a place as big as the screen cannot be spared: then as little of it as possible is hidden
  const hidden = (p: Point) => { const r = boxOf(p); return keep ? Math.max(0, Math.min(r.right, keep.right) - Math.max(r.left, keep.left)) * Math.max(0, Math.min(r.bottom, keep.bottom) - Math.max(r.top, keep.top)) : 0; };
  return inside.reduce<Point | null>((best, p) => (!best || hidden(p) < hidden(best) ? p : best), null) ?? { x, y: clamp(body.top - b.h - m, screen.top, screen.bottom - b.h) };
}
