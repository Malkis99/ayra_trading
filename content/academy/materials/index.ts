import type { Material } from "../types";
import { material as biases } from "./biases";
import { material as drawdownRuin } from "./drawdown-ruin";
import { material as fomoImpulse } from "./fomo-impulse";
import { material as liquidityBehavior } from "./liquidity-behavior";
import { material as macroIndicators } from "./macro-indicators";
import { material as marketParticipants } from "./market-participants";
import { material as marketStructure } from "./market-structure";
import { material as orderTypes } from "./order-types";
import { material as policyRate } from "./policy-rate";
import { material as riskPerTrade } from "./risk-per-trade";
import { material as tradeJournal } from "./trade-journal";
import { material as tradingPlan } from "./trading-plan";

/**
 * Published materials of the official knowledge base, one file per topic. Adding a topic's material = one new file and one
 * line here; nothing else in the Academy changes. A topic missing from this list is shown as «in preparation».
 */
export const MATERIALS: readonly Material[] = [
  marketParticipants, orderTypes, marketStructure, liquidityBehavior, macroIndicators, policyRate,
  biases, fomoImpulse, riskPerTrade, drawdownRuin, tradingPlan, tradeJournal,
];
