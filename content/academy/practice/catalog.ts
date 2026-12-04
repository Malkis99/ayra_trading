/**
 * The light list of practice sets: topic and number of tasks. The Practice tab and the topic pages show it without shipping
 * every task to the browser; lib/academy/practice.test.ts checks it matches the practice files exactly.
 */
export const PRACTICE_CATALOG: readonly { topic: string; tasks: number }[] = [
  { topic: "topic_market_participants", tasks: 6 },
  { topic: "topic_order_types", tasks: 6 },
  { topic: "topic_market_structure", tasks: 6 },
  { topic: "topic_liquidity_behavior", tasks: 6 },
  { topic: "topic_macro_indicators", tasks: 6 },
  { topic: "topic_policy_rate", tasks: 6 },
  { topic: "topic_biases", tasks: 6 },
  { topic: "topic_psychology", tasks: 6 },
  { topic: "topic_risk_mgmt", tasks: 6 },
  { topic: "topic_drawdown", tasks: 5 },
  { topic: "topic_discipline", tasks: 5 },
  { topic: "topic_journal", tasks: 6 },
];
