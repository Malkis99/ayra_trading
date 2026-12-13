import type { RiskLimit } from "./types";

/** Why a well-formed plan limit cannot be saved; each maps to one short localized hint next to the field. */
export type LimitProblem = "negative" | "percentOver100" | "wholeNumber" | "tradingDays";

/** A loss/risk cap with an exact unit and a finite value (shape already checked). */
export const capProblem = (cap: RiskLimit | undefined): LimitProblem | undefined =>
  !cap ? undefined : cap.value < 0 ? "negative" : cap.type === "percent" && cap.value > 100 ? "percentOver100" : undefined;

/** A count of trades: a whole number from 0 (shape already checked: a finite number or absent). */
export const countProblem = (n: number | undefined): LimitProblem | undefined =>
  n === undefined || (Number.isInteger(n) && n >= 0) ? undefined : "wholeNumber";
