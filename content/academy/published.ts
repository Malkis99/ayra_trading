/**
 * Topics whose material is published (materials/index.ts). Kept as a plain list so that lists and cards can mark them without
 * shipping every material to the browser; lib/academy/materials.test.ts checks it matches the material files exactly.
 */
export const PUBLISHED_TOPIC_IDS: readonly string[] = [
  "topic_market_participants", "topic_order_types", "topic_market_structure", "topic_liquidity_behavior", "topic_macro_indicators", "topic_policy_rate",
  "topic_biases", "topic_psychology", "topic_risk_mgmt", "topic_drawdown", "topic_discipline", "topic_journal",
];

/** The version of each published material, so a «studied» mark can tell it was made on an earlier one (checked like the list above). */
export const PUBLISHED_MATERIAL_VERSIONS: Readonly<Record<string, string>> = {
  topic_market_participants: "1.1", topic_order_types: "1.1", topic_market_structure: "1.0", topic_liquidity_behavior: "1.1",
  topic_macro_indicators: "1.0", topic_policy_rate: "1.1", topic_biases: "1.1", topic_psychology: "1.2",
  topic_risk_mgmt: "1.2", topic_drawdown: "1.1", topic_discipline: "1.1", topic_journal: "1.1",
};
