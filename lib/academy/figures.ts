/** Ids of the explanatory figures a material may reference (drawn in components/academy/figures.tsx). */
export const FIGURE_IDS = [
  "order-book", "market-structure", "liquidity-sweep", "release-surprise", "rate-transmission",
  "value-function", "breakeven-winrate", "drawdown-recovery", "plan-flow",
] as const;
export type FigureId = typeof FIGURE_IDS[number];
