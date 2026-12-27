import type { WindowId } from "./sessions";

/**
 * Days off of the markets (owner 2026-12-27: on Christmas the sessions went on as usual). Our own lists, no requests.
 *
 * The whole forex market rests on two days a year, Christmas Day and New Year's Day: a rule, see `isForexHoliday`.
 * On any other holiday it goes on, only the exchange of that city is closed; those dates move every year, so they are
 * listed below from the official pages (read 2026-12-27) from 25 December 2026 on; earlier ones are never shown.
 * Update once a year (a test fails two months before the lists run out). Only weekdays; short days are not days off.
 *
 * - us: https://www.nyse.com/markets/hours-calendars
 * - uk: https://www.gov.uk/bank-holidays.json (England and Wales; the London Stock Exchange rests on the same days)
 * - jp: https://www.jpx.co.jp/english/corporate/about-jpx/calendar/index.html
 * - de: https://www.cashmarket.deutsche-boerse.com/cash-en/trading/trading-calendar-and-trading-hours
 * - au: https://www.asx.com.au/markets/market-resources/trading-hours-calendar/cash-market-trading-hours/trading-calendar
 *   (26 April 2027 is a trading day there)
 * - hk: general holidays for 2027, https://www.gov.hk/en/about/abouthk/holiday/2027.htm. The page could not be read
 *   automatically: the dates were compared in several published HKEX calendars.
 * - nz: national public holidays for 2027 with their observed days, https://www.govt.nz/browse/work/public-holidays-and-work/
 *   NZX had not published its own 2027 calendar yet.
 */
type Calendar = "us" | "uk" | "jp" | "de" | "au" | "hk" | "nz";

/** The last day the lists cover. */
export const HOLIDAYS_UNTIL = "2027-12-31";

export const EXCHANGE_HOLIDAYS: Record<Calendar, readonly string[]> = {
  us: [
    "2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05",
    "2027-09-06", "2027-11-25", "2027-12-24",
  ],
  uk: [
    "2026-12-25", "2026-12-28", "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30",
    "2027-12-27", "2027-12-28",
  ],
  jp: [
    "2026-12-31", "2027-01-01", "2027-01-11", "2027-02-11", "2027-02-23", "2027-03-22", "2027-04-29", "2027-05-03",
    "2027-05-04", "2027-05-05", "2027-07-19", "2027-08-11", "2027-09-20", "2027-09-23", "2027-10-11", "2027-11-03",
    "2027-11-23", "2027-12-31",
  ],
  de: ["2026-12-25", "2026-12-31", "2027-01-01", "2027-03-26", "2027-03-29", "2027-12-24", "2027-12-31"],
  au: ["2026-12-25", "2026-12-28", "2027-01-01", "2027-01-26", "2027-03-26", "2027-03-29", "2027-06-14", "2027-12-27", "2027-12-28"],
  hk: [
    "2026-12-25", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-03-29", "2027-04-05", "2027-05-13",
    "2027-06-09", "2027-07-01", "2027-09-16", "2027-10-01", "2027-10-08", "2027-12-27",
  ],
  nz: [
    "2026-12-25", "2026-12-28", "2027-01-01", "2027-01-04", "2027-02-08", "2027-03-26", "2027-03-29", "2027-04-26",
    "2027-06-07", "2027-06-25", "2027-10-25", "2027-12-27", "2027-12-28",
  ],
};

/** Days the NYSE closes at 13:00 New York instead of 16:00 (the same page). */
export const NYSE_EARLY_CLOSES: readonly string[] = ["2027-11-26"];

/** A killzone rests together with its session. */
const CALENDAR_OF: Record<WindowId, Calendar> = {
  asia: "jp", london: "uk", newyork: "us", sydney: "au", wellington: "nz", hongkong: "hk", frankfurt: "de", chicago: "us",
  londonKz: "uk", newyorkKz: "us",
};

type Day = { y: number; mo: number; d: number };
export const dayKey = ({ y, mo, d }: Day) => `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export type ForexHoliday = "christmas" | "newYear";
/** The day off of the whole forex market, by the trading day (it runs from 17:00 New York to 17:00 of the next day). */
export function forexHolidayOf({ mo, d }: Day): ForexHoliday | null {
  return mo === 12 && d === 25 ? "christmas" : mo === 1 && d === 1 ? "newYear" : null;
}

/** Is this calendar day of the window's city a day off there (or for the whole market)? */
export function isCityHoliday(id: WindowId, day: Day): boolean {
  return forexHolidayOf(day) !== null || EXCHANGE_HOLIDAYS[CALENDAR_OF[id]].includes(dayKey(day));
}

export const isNyseHoliday = (day: Day) => isCityHoliday("newyork", day);
