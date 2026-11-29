import type { Account, Strategy, Trade } from "./types";
import { calculateProcessScore } from "./process-score";

/** No strategy history is stored: an id match alone is not evidence of the old rules. */
export function canReviewScore(trade: Trade, strategy?: Strategy | null): boolean {
  return Boolean(strategy && trade.strategyId === strategy.id && trade.strategyVersion === strategy.version &&
    (!trade.processScoreSnapshot || trade.processScoreSnapshot.formulaVersion === "1.0"));
}

export function reviewScore(trade: Trade, strategy?: Strategy | null, account?: Account | null, now?: string) {
  if (!canReviewScore(trade, strategy)) return { status: "blocked" as const, trade };
  const result = calculateProcessScore(trade, strategy, account, now);
  const comparable = (snapshot: Trade["processScoreSnapshot"]) => snapshot && {
    score: snapshot.score, formulaVersion: snapshot.formulaVersion,
    components: snapshot.components, mistakesPenalty: snapshot.mistakesPenalty,
  };
  if (trade.processScore === result.score && JSON.stringify(comparable(trade.processScoreSnapshot)) === JSON.stringify(comparable(result.snapshot))) {
    return { status: "unchanged" as const, trade };
  }
  return { status: "updated" as const, trade: { ...trade, processScore: result.score, processScoreSnapshot: result.snapshot } };
}

/** N/A and unanswered checks do not enter the applicable-rule denominator (formula 1.0). */
export function ruleSummary(trade: Trade, strategy?: Strategy | null): string {
  const checks = trade.ruleChecks ?? {};
  const ids = canReviewScore(trade, strategy) ? strategy!.rules.map(rule => rule.id) : Object.keys(checks);
  const applicable = ids.filter(id => checks[id] === "passed" || checks[id] === "failed");
  return applicable.length ? `${applicable.filter(id => checks[id] === "passed").length}/${applicable.length}` : "—";
}

export type QuickTradePatch = Pick<Partial<Trade>, "instrument" | "session" | "ruleChecks">;
export type ScoreFeedback = "blocked" | "current" | "updated" | "reviewError";

/** Uses the existing repository's confirmed local write; cloud acknowledgement is not claimed. */
export function persistReviewedTrade(
  expected: Trade,
  getFresh: () => Trade | null,
  save: (trade: Trade) => Trade,
  prepare: (fresh: Trade) => Trade,
): Trade {
  const fresh = getFresh();
  if (!fresh || fresh.deletedAt || fresh.updatedAt !== expected.updatedAt) throw new Error("Trade changed; reopen before editing");
  const next = prepare(fresh);
  return next === fresh ? fresh : save(next);
}
