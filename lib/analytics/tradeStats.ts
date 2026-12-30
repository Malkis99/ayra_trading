export interface TradeStatInput {
  pnl: number;
  rMultiple?: number | null;
}

export interface TradeStats {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
  profitFactor: number | null;
  expectancy: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  maxDrawdown: number;
  longestWinStreak: number;
  longestLossStreak: number;
  currentStreak: number;
  rCount: number;
  totalR: number;
  avgR: number | null;
}

export function computeTradeStats(trades: readonly TradeStatInput[]): TradeStats {
  // Filter valid trades: pnl must be a finite number
  const valid: TradeStatInput[] = [];
  for (const t of trades) {
    if (typeof t.pnl !== "number" || !Number.isFinite(t.pnl)) continue;
    valid.push(t);
  }

  const totalTrades = valid.length;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0; // sum of negative pnl (negative)
  for (const t of valid) {
    if (t.pnl > 0) {
      wins++;
      grossProfit += t.pnl;
    } else if (t.pnl < 0) {
      losses++;
      grossLoss += t.pnl;
    } else {
      breakeven++;
    }
  }

  const winRate = totalTrades === 0 ? null : wins / totalTrades;

  // expectancy: average pnl; null if 0 trades or non-finite sum
  let sumPnl = 0;
  let sumFinite = true;
  for (const t of valid) {
    sumPnl += t.pnl;
    if (!Number.isFinite(sumPnl)) {
      sumFinite = false;
    }
  }
  const expectancy = totalTrades === 0 || !sumFinite ? null : sumPnl / totalTrades;

  const avgWin = wins === 0 ? null : grossProfit / wins;
  const avgLoss = losses === 0 ? null : Math.abs(grossLoss) / losses;

  // profitFactor
  let profitFactor: number | null = null;
  if (totalTrades === 0 || losses === 0) {
    profitFactor = null;
  } else {
    // losses > 0
    if (grossProfit === 0) {
      profitFactor = 0;
    } else if (!Number.isFinite(grossProfit) || !Number.isFinite(grossLoss)) {
      profitFactor = null;
    } else {
      const pf = grossProfit / Math.abs(grossLoss);
      profitFactor = Number.isFinite(pf) ? pf : null;
    }
  }
  // handle non-finite counters etc already 0

  // maxDrawdown, streaks
  let running = 0;
  let peak = 0;
  let maxDrawdown = 0;
  let longestWinStreak = 0;
  let longestLossStreak = 0;
  let currentWin = 0;
  let currentLoss = 0;
  let currentStreak = 0;
  for (const t of valid) {
    running += t.pnl;
    if (running > peak) peak = running;
    const dd = peak - running;
    if (Number.isFinite(dd) && dd > maxDrawdown) maxDrawdown = dd;
    if (t.pnl > 0) {
      currentWin++;
      currentLoss = 0;
      if (currentWin > longestWinStreak) longestWinStreak = currentWin;
      currentStreak = currentWin;
    } else if (t.pnl < 0) {
      currentLoss++;
      currentWin = 0;
      if (currentLoss > longestLossStreak) longestLossStreak = currentLoss;
      currentStreak = -currentLoss;
    } else {
      currentWin = 0;
      currentLoss = 0;
      currentStreak = 0;
    }
  }

  // R metrics
  let rCount = 0;
  let totalR = 0;
  let totalRFinite = true;
  for (const t of valid) {
    const r = t.rMultiple;
    if (typeof r === "number" && Number.isFinite(r)) {
      rCount++;
      totalR += r;
      if (!Number.isFinite(totalR)) totalRFinite = false;
    }
  }
  const avgR = rCount === 0 || !totalRFinite ? null : (Number.isFinite(totalR / rCount) ? totalR / rCount : null);

  return {
    totalTrades,
    wins,
    losses,
    breakeven,
    winRate,
    profitFactor,
    expectancy,
    avgWin: avgWin === null ? null : (Number.isFinite(avgWin) ? avgWin : null),
    avgLoss: avgLoss === null ? null : (Number.isFinite(avgLoss) ? avgLoss : null),
    maxDrawdown,
    longestWinStreak,
    longestLossStreak,
    currentStreak,
    rCount,
    totalR: totalRFinite ? totalR : 0,
    avgR,
  };
}