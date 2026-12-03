/**
 * Topics whose material is published (materials/index.ts). Kept as a plain list so that lists and cards can mark them without
 * shipping every material to the browser; lib/academy/materials.test.ts checks it matches the material files exactly.
 */
export const PUBLISHED_TOPIC_IDS: readonly string[] = [
  "topic_market_participants", "topic_order_types", "topic_market_structure", "topic_liquidity_behavior", "topic_macro_indicators", "topic_policy_rate",
  "topic_biases", "topic_psychology", "topic_risk_mgmt", "topic_drawdown", "topic_discipline", "topic_journal",
];
