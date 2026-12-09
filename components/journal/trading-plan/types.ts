import type { TradingPlan, WeekPlan } from "@/lib/journal/types";

/** The single writer of the day draft: every section edits the plan only through the editor's queue. */
export type DayPlanUpdate = (updater: (previous: TradingPlan) => TradingPlan) => void;
/** The single writer of the week draft. */
export type WeekPlanUpdate = (updater: (previous: WeekPlan) => WeekPlan) => void;
