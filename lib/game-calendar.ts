/**
 * The calendar contract of the game day and of a personal quest's life (PLAN-SAFETY). Days are civil dates of
 * 0001-01-01 … 9999-12-31 (lib/date-time-input.ts); the game day must also leave room for what the game derives from it.
 */
import { addDaysToKey, isDayKey } from "./day-key";

/** Length of a personal quest in days (its rules live in lib/personal-quests.ts). */
export const PQ_PERIOD_DAYS = 30;

/**
 * How far the game looks ahead of its day: tomorrow (+1), the rest of the week (up to +6) and the end of a personal quest
 * started on it (+29, shown by the start wizard before the quest exists).
 */
export const GAME_DAY_REACH = PQ_PERIOD_DAYS - 1;

export const FIRST_GAME_DAY = "0001-01-01";
/** The last day that can be a game day: everything derived from it still fits 9999-12-31. */
export const LAST_GAME_DAY = addDaysToKey("9999-12-31", -GAME_DAY_REACH); // 9999-12-02

/** A day that can be the game day (saved or taken from the device clock). */
export const isGameDay = (day: unknown): day is string => isDayKey(day) && day >= FIRST_GAME_DAY && day <= LAST_GAME_DAY;

/**
 * The last day a personal quest can start: its life is days 1 … 30 (startDay … startDay + 29, marks on each of them) and
 * the report and completion from day 31 (startDay + 30, the first day after the period). All of them must be game days.
 */
export const LAST_QUEST_START_DAY = addDaysToKey(LAST_GAME_DAY, -PQ_PERIOD_DAYS); // 9999-11-02

/** A personal quest started on `day` can be lived to its end: every day of its life is a game day. */
export const questStartFits = (day: unknown): day is string => isGameDay(day) && day <= LAST_QUEST_START_DAY;
