/**
 * The arithmetic behind every worked example of the Academy materials (AC-2). The materials state the numbers in words;
 * lib/academy/calc.test.ts recomputes each of them here, so a typo in a material fails the build instead of teaching it.
 * Models are the simple textbook ones the materials name: independent trades, a fixed win rate, a fixed risk per trade.
 */

/** Lots whose loss at the stop equals the risk, rounded down to the lot step (rounding up would exceed the risk). */
export function positionSize(balance: number, riskFraction: number, stopPips: number, pipValuePerLot: number, lotStep = 0.01): number {
  const exact = (balance * riskFraction) / (stopPips * pipValuePerLot);
  return Math.floor(exact / lotStep + 1e-9) * lotStep;
}

/** Win rate at which a strategy with reward R per 1 unit of risk breaks even (costs ignored): 1 / (1 + R). */
export const breakevenWinRate = (reward: number) => 1 / (1 + reward);

/** Average result per trade in money: p·win − (1 − p)·loss. */
export const expectancy = (winRate: number, avgWin: number, avgLoss: number) => winRate * avgWin - (1 - winRate) * avgLoss;

/** Gain needed to return to the peak after a drawdown d (both fractions): d / (1 − d). */
export const recoveryGain = (drawdown: number) => drawdown / (1 - drawdown);

/** Drawdown after n losses in a row when each loses the same fraction r of the current balance: 1 − (1 − r)^n. */
export const drawdownAfterLosses = (r: number, n: number) => 1 - Math.pow(1 - r, n);

/** Probability of at least one run of ≥ k losses in n independent trades with loss probability q (exact, dynamic programming). */
export function losingStreakProbability(n: number, k: number, q: number): number {
  let run = new Array<number>(k).fill(0);
  run[0] = 1;
  for (let i = 0; i < n; i += 1) {
    const next = new Array<number>(k).fill(0);
    for (let j = 0; j < k; j += 1) {
      if (!run[j]) continue;
      next[0] += run[j] * (1 - q);
      if (j + 1 < k) next[j + 1] += run[j] * q;
    }
    run = next;
  }
  return 1 - run.reduce((a, b) => a + b, 0);
}

/**
 * Probability that the balance falls to `floor` (e.g. 0.5 = half the start) at any point within n trades, risking the fraction r
 * of the current balance each time, winning R·r with probability p, losing r otherwise. Exact over all (wins, losses) paths.
 */
export function ruinProbability(n: number, p: number, r: number, reward: number, floor: number): number {
  const up = Math.log(1 + r * reward);
  const down = Math.log(1 - r);
  const limit = Math.log(floor);
  let states = new Map<string, number>([["0,0", 1]]);
  let hit = 0;
  for (let i = 0; i < n; i += 1) {
    const next = new Map<string, number>();
    for (const [key, pr] of states) {
      const [w, l] = key.split(",").map(Number);
      const win = `${w + 1},${l}`;
      next.set(win, (next.get(win) ?? 0) + pr * p);
      if (w * up + (l + 1) * down <= limit + 1e-12) hit += pr * (1 - p);
      else {
        const loss = `${w},${l + 1}`;
        next.set(loss, (next.get(loss) ?? 0) + pr * (1 - p));
      }
    }
    states = next;
  }
  return hit;
}

/** Average fill of a market order that takes the listed offers in turn: Σ price·size / Σ size. */
export function averageFill(levels: { price: number; size: number }[], quantity: number): number {
  let left = quantity;
  let cost = 0;
  for (const level of levels) {
    const take = Math.min(left, level.size);
    cost += take * level.price;
    left -= take;
    if (left <= 0) break;
  }
  if (left > 0) throw new Error("not enough offers");
  return cost / quantity;
}
