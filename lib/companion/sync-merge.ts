import { normalizeDesk, type CompanionDesk } from "./desk";
import { DEFAULT_COMPANION, normalizeCompanion, normalizeState, type CompanionSettings, type CompanionState } from "./model";

/**
 * What the companion keeps for a person on every device (docs/companion-09.md), as small named values («atoms»): one
 * setting, one reminder, one calendar entry. Two devices are merged value by value against the copy both had last, so a
 * change of one never wipes out a change of the other. Pure functions, no storage and no network.
 *
 * Not here, because it belongs to the device: the timer, the snooze, the sums, the place and size of the figure, the
 * edge, size and pin of the window, the voice, the time of the last word.
 */
export type Atoms = Record<string, unknown>;
/** Rows of public.companion_records (migration 0035): «main» and «days-YYYY-MM». */
export type Rows = Record<string, Atoms>;
export interface Records { settings: CompanionSettings; state: CompanionState; desk: CompanionDesk }

const SETTINGS = ["on", "skin", "color", "wear", "name", "manner", "talks", "often", "walk", "lively", "chat"] as const;
const WINDOW = ["accent", "glass", "closed", "hide"] as const;
export const MAIN = "main";
export const isRowId = (id: string) => id === MAIN || /^days-20[2-9]\d-(0[1-9]|1[0-2])$/.test(id);

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** The same text for the same value, whatever the order of its keys (the database keeps its own order). */
export const canon = (v: unknown): string =>
  v === undefined ? "" : plain(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : Array.isArray(v) ? `[${v.map(canon).join(",")}]` : JSON.stringify(v);
export const same = (a: unknown, b: unknown) => canon(a) === canon(b);

/** A default is not written down: the absence of a value means it. */
export function toRows({ settings, state, desk }: Records): Rows {
  const main: Atoms = {}, rows: Rows = { [MAIN]: main };
  for (const k of SETTINGS) if (settings[k] !== DEFAULT_COMPANION[k]) main[`s.${k}`] = settings[k];
  for (const k of WINDOW) if (!same(settings.win[k], DEFAULT_COMPANION.win[k])) main[`w.${k}`] = settings.win[k];
  for (const { id, ...r } of settings.reminders) main[`r.${id}`] = r;
  for (const { id, ...a } of desk.alarms) main[`a.${id}`] = a;
  for (const [k, n] of Object.entries(desk.point)) main[`p.${k}`] = n;
  for (const k of state.done) main[`d.${k}`] = 1;
  for (const [k, n] of Object.entries(state.later)) main[`l.${k}`] = n;
  for (const [k, n] of Object.entries(state.said)) main[`n.${k}`] = n;
  for (const k of state.toured) main[`t.${k}`] = 1;
  if (state.mute) main["m.mute"] = state.mute;
  if (state.met) main["m.met"] = true;
  for (const [day, list] of Object.entries(desk.days)) {
    const id = `days-${day.slice(0, 7)}`;
    if (!isRowId(id)) continue; // such a day stays on the device
    for (const { id: entry, ...e } of list) (rows[id] ??= {})[`e.${day}.${entry}`] = e;
  }
  return rows;
}

/** The records with these values; what belongs to the device is taken from `now`. Order: as here now, then the new ones. */
export function fromRows(rows: Rows, now: Records): Records {
  const main = rows[MAIN] ?? {}, of = (p: string) => Object.entries(main).filter(([k]) => k.startsWith(`${p}.`)).map(([k, v]) => [k.slice(p.length + 1), v] as const);
  const list = (p: string, here: { id: string }[]) => {
    const all = new Map(of(p)), ids = [...here.map((x) => x.id).filter((id) => all.has(id)), ...Array.from(all.keys()).filter((id) => !here.some((x) => x.id === id)).sort()];
    return ids.map((id) => ({ ...(all.get(id) as object), id }));
  };
  const settings: Record<string, unknown> = { ...now.settings, reminders: list("r", now.settings.reminders) };
  for (const k of SETTINGS) settings[k] = main[`s.${k}`] ?? DEFAULT_COMPANION[k];
  settings.win = { ...now.settings.win, ...Object.fromEntries(WINDOW.map((k) => [k, main[`w.${k}`] ?? DEFAULT_COMPANION.win[k]])) };

  const days: Record<string, unknown[]> = {}, known = (day: string, id: string) => { const i = (now.desk.days[day] ?? []).findIndex((e) => e.id === id); return i < 0 ? 1e6 : i; };
  for (const [day, l] of Object.entries(now.desk.days)) if (!isRowId(`days-${day.slice(0, 7)}`)) days[day] = l;
  for (const [row, atoms] of Object.entries(rows)) if (row !== MAIN) for (const [k, v] of Object.entries(atoms)) {
    const m = /^e\.(\d{4}-\d{2}-\d{2})\.([\w-]{1,64})$/.exec(k);
    if (m && `days-${m[1].slice(0, 7)}` === row && plain(v)) (days[m[1]] ??= []).push({ ...v, id: m[2] });
  }
  for (const [day, l] of Object.entries(days)) (l as { id: string }[]).sort((a, b) => known(day, a.id) - known(day, b.id) || (a.id < b.id ? -1 : 1));

  return {
    settings: normalizeCompanion(settings),
    // the oldest ticks go first when there are too many
    state: normalizeState({ ...now.state, done: of("d").map(([k]) => k).sort(), later: Object.fromEntries(of("l")), said: Object.fromEntries(of("n")), toured: of("t").map(([k]) => k), mute: main["m.mute"], met: main["m.met"] }),
    desk: normalizeDesk({ ...now.desk, days, alarms: list("a", now.desk.alarms), point: Object.fromEntries(of("p")) }),
  };
}

/** A value both sides changed since `base`: a change beats a removal, the parts of an entry are merged one by one. */
function both(key: string, base: unknown, here: unknown, cloud: unknown): unknown {
  if (here === undefined) return cloud;
  if (cloud === undefined) return here;
  if (/^[ln]\./.test(key) && typeof here === "number" && typeof cloud === "number") return Math.max(here, cloud);
  if (plain(here) && plain(cloud)) {
    const b = plain(base) ? base : {};
    return Object.fromEntries(Array.from(new Set([...Object.keys(cloud), ...Object.keys(here)])).flatMap((k) => {
      const v = one(`.${k}`, b[k], here[k], cloud[k], base === undefined);
      return v === undefined ? [] : [[k, v]];
    }));
  }
  return base === undefined ? cloud : here;
}
function one(key: string, base: unknown, here: unknown, cloud: unknown, first = base === undefined): unknown {
  if (same(here, cloud) || same(cloud, base)) return here;
  if (same(here, base)) return cloud;
  return both(key, first ? undefined : base, here, cloud);
}
export function mergeAtoms(base: Atoms, here: Atoms, cloud: Atoms): Atoms {
  const out: Atoms = {};
  for (const k of Array.from(new Set([...Object.keys(cloud), ...Object.keys(here)]))) {
    const v = one(k, base[k], here[k], cloud[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
