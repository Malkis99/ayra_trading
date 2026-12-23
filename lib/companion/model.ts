/**
 * AYRA Companion: the assistant of every AYRA user (docs/companion-01.md). Settings and small state only, per account
 * space on this device (lib/storage/companion.ts). No model calls, no network, no rewards: everything it says is counted
 * from the person's own saved data.
 */
export const COMPANION_SKINS = ["fox", "bot", "octo", "owl"] as const;
export type CompanionSkin = (typeof COMPANION_SKINS)[number];
/** Colour of the body as a turn of the hue; «violet» is the drawing as it is. */
export const COMPANION_COLORS = { violet: 0, blue: -45, green: -112, rose: 66 } as const;
export type CompanionColor = keyof typeof COMPANION_COLORS;
export const COMPANION_COLOR_IDS = Object.keys(COMPANION_COLORS) as CompanionColor[];
/** Swatches of the picker (the main body colour after the turn). */
export const COLOR_SWATCH: Record<CompanionColor, string> = { violet: "#9a78ec", blue: "#6aa0ee", green: "#5cc48a", rose: "#e07fc0" };
/** Wearables; the crown opens at the level of the wardrobe's crown (lib/items.ts, item 10). */
export const COMPANION_WEAR = { none: 1, cap: 1, headphones: 2, crown: 4 } as const;
export type CompanionWear = keyof typeof COMPANION_WEAR;
export const COMPANION_WEAR_IDS = Object.keys(COMPANION_WEAR) as CompanionWear[];
export const wearUnlocked = (wear: CompanionWear, level: number) => level >= COMPANION_WEAR[wear];

export const COMPANION_SIZES = { s: 56, m: 76, l: 100 } as const;
export type CompanionSize = keyof typeof COMPANION_SIZES;
export const COMPANION_MANNERS = ["friend", "mentor", "coach", "analyst"] as const;
export type CompanionManner = (typeof COMPANION_MANNERS)[number];
export const COMPANION_OFTEN = ["rare", "normal", "often"] as const;
export type CompanionOften = (typeof COMPANION_OFTEN)[number];
export type CompanionMood = "idle" | "wait" | "done" | "think" | "talk" | "sleep" | "alert";

export const REMINDER_LIMIT = 12;
export const REMINDER_TEXT = 80;
export const NAME_LIMIT = 16;

export interface CompanionReminder {
  id: string;
  text: string;
  /** "HH:MM" in the account's time zone. */
  at: string;
  /** 0 = Monday … 6 = Sunday; empty: every day. */
  days: number[];
}

export interface CompanionSettings {
  /** Shown on the pages; the profile tab stays. */
  on: boolean;
  skin: CompanionSkin;
  color: CompanionColor;
  wear: CompanionWear;
  /** Own name; empty: the name of the character in the current language. */
  name: string;
  size: CompanionSize;
  manner: CompanionManner;
  /** Speaks first. */
  talks: boolean;
  often: CompanionOften;
  /** Says it aloud with a voice of the browser. */
  aloud: boolean;
  reminders: CompanionReminder[];
}

/** What was already said and answered; days older than two are dropped. */
export interface CompanionState {
  /** Reminders ticked today: `${day}|${id}`. */
  done: string[];
  /** Not before this time (ms) about the same thing. */
  later: Record<string, number>;
  /** How many times it was said: `${day}|${key}`. */
  said: Record<string, number>;
  /** The day it was asked to be quiet. */
  mute: string;
  last: number;
  /** The first greeting was seen. */
  met: boolean;
}

export const DEFAULT_COMPANION: CompanionSettings = {
  on: true, skin: "fox", color: "violet", wear: "none", name: "", size: "m", manner: "friend", talks: true, often: "normal", aloud: false, reminders: [],
};
export const EMPTY_STATE: CompanionState = { done: [], later: {}, said: {}, mute: "", last: 0, met: false };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const clean = (v: unknown, max: number) => (typeof v === "string" ? Array.from(v.replace(/\s+/g, " ").trim()).slice(0, max).join("") : "");

export function normalizeReminder(raw: unknown): CompanionReminder | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = clean(r.text, REMINDER_TEXT);
  if (!text || typeof r.at !== "string" || !HHMM.test(r.at) || typeof r.id !== "string" || !/^[\w-]{1,64}$/.test(r.id)) return null;
  const days = Array.isArray(r.days) ? Array.from(new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))).sort() : [];
  return { id: r.id, text, at: r.at, days: days.length === 7 ? [] : days };
}

/** Anything broken in the saved record falls back to its default. */
export function normalizeCompanion(raw: unknown): CompanionSettings {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_COMPANION;
  const seen = new Set<string>();
  const reminders = (Array.isArray(v.reminders) ? v.reminders : []).map(normalizeReminder)
    .filter((r): r is CompanionReminder => !!r && !seen.has(r.id) && !!seen.add(r.id)).slice(0, REMINDER_LIMIT);
  return {
    on: bool(v.on, d.on), skin: oneOf(COMPANION_SKINS, v.skin, d.skin), color: oneOf(COMPANION_COLOR_IDS, v.color, d.color), wear: oneOf(COMPANION_WEAR_IDS, v.wear, d.wear),
    name: clean(v.name, NAME_LIMIT), size: oneOf(Object.keys(COMPANION_SIZES) as CompanionSize[], v.size, d.size), manner: oneOf(COMPANION_MANNERS, v.manner, d.manner),
    talks: bool(v.talks, d.talks), often: oneOf(COMPANION_OFTEN, v.often, d.often), aloud: bool(v.aloud, d.aloud), reminders,
  };
}

export function normalizeState(raw: unknown): CompanionState {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const numbers = (x: unknown) => Object.fromEntries(Object.entries(x && typeof x === "object" ? (x as object) : {}).filter(([, n]) => typeof n === "number" && Number.isFinite(n))) as Record<string, number>;
  return {
    done: Array.isArray(v.done) ? v.done.filter((x): x is string => typeof x === "string") : [], later: numbers(v.later), said: numbers(v.said),
    mute: typeof v.mute === "string" ? v.mute : "", last: typeof v.last === "number" && Number.isFinite(v.last) ? v.last : 0, met: v.met === true,
  };
}
