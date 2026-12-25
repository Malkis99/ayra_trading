/** What a run of losses does to a balance, and how many stops a limit holds: arithmetic over the person's own numbers. */
export const RUNS = [3, 5, 10] as const;

export interface Run { n: number; /** Lost share of the balance, percent. */ lost: number; /** Gain needed to come back, percent. */ back: number }

export function runs(risk: number | undefined): Run[] {
  if (risk === undefined || !Number.isFinite(risk) || risk <= 0 || risk >= 100) return [];
  return RUNS.map((n) => {
    const left = (1 - risk / 100) ** n;
    return { n, lost: (1 - left) * 100, back: (1 / left - 1) * 100 };
  });
}
/** Whole stops that fit before the limit is reached; the stop that reaches it is not counted. */
export function stopsBefore(remaining: number | undefined, stop: number | undefined): number | null {
  if (remaining === undefined || stop === undefined || !Number.isFinite(remaining) || !(stop > 0)) return null;
  return remaining <= 0 ? 0 : Math.max(0, Math.ceil(remaining / stop - 1e-9) - 1);
}
