import { categoryOf, type InstrumentId } from "./instruments";
import { NYSE_EARLY_CLOSES, dayKey, isNyseHoliday } from "./holidays";
import { NEW_YORK, instantOf, isForexOpen, nextForexClose, nextForexOpen, wallAt } from "./sessions";

/**
 * «Market open / closed» next to the chart (PR «Fullscreen + time and session», owner's idea 2026-11-01). Our own
 * calculation, no data:
 * - crypto trades around the clock;
 * - forex, indices, commodities and bonds (CFD feeds) follow the forex week, Sunday 17:00 – Friday 17:00 New York;
 *   without Christmas and New Year's Day; the daily breaks of CFDs and the holidays of their exchanges are not counted
 *   (and the line says so);
 * - US stocks follow the NYSE hours, 09:30–16:00 New York, Monday–Friday, with its holidays and early closes.
 */
export type MarketKind = "crypto" | "forex" | "cfd" | "stocks";

export function marketKindOf(id: InstrumentId): MarketKind {
  const category = categoryOf(id);
  if (category === "crypto") return "crypto";
  if (category === "stocks") return "stocks";
  if (category === "forex") return "forex";
  return "cfd";
}

export interface MarketState {
  open: boolean;
  /** When it closes (open) or opens (closed); null — around the clock. */
  changeAt: number | null;
}

const NYSE_OPEN = 9 * 60 + 30;
const NYSE_CLOSE = 16 * 60;
const NYSE_EARLY_CLOSE = 13 * 60;

/** The New York instant of `minutes` after midnight, `addDays` days after the New York date of `ms`. */
function newYorkAt(ms: number, addDays: number, minutes: number): number {
  const w = wallAt(ms, NEW_YORK);
  const day = new Date(Date.UTC(w.y, w.mo - 1, w.d + addDays));
  return instantOf(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Math.floor(minutes / 60), minutes % 60, NEW_YORK);
}

/** NYSE hours: Monday–Friday 09:30–16:00 New York, closed on its holidays, until 13:00 on the listed short days. */
export function nyseState(ms: number): MarketState {
  const w = wallAt(ms, NEW_YORK);
  const min = w.h * 60 + w.mi;
  const works = (add: number) => {
    const day = new Date(Date.UTC(w.y, w.mo - 1, w.d + add));
    const wd = day.getUTCDay();
    return wd >= 1 && wd <= 5 && !isNyseHoliday({ y: day.getUTCFullYear(), mo: day.getUTCMonth() + 1, d: day.getUTCDate() });
  };
  const close = NYSE_EARLY_CLOSES.includes(dayKey(w)) ? NYSE_EARLY_CLOSE : NYSE_CLOSE;
  if (works(0) && min >= NYSE_OPEN && min < close) return { open: true, changeAt: newYorkAt(ms, 0, close) };
  // the opening of the next working day
  for (let add = min < NYSE_OPEN ? 0 : 1; add <= 10; add++) {
    if (works(add)) return { open: false, changeAt: newYorkAt(ms, add, NYSE_OPEN) };
  }
  return { open: false, changeAt: null };
}

export function marketState(kind: MarketKind, ms: number): MarketState {
  if (kind === "crypto") return { open: true, changeAt: null };
  if (kind === "stocks") return nyseState(ms);
  const open = isForexOpen(ms);
  return { open, changeAt: open ? nextForexClose(ms) : nextForexOpen(ms) };
}
