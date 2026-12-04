import type { PracticeSet } from "../types";
import { practice as marketParticipants } from "./market-participants";
import { practice as orderTypes } from "./order-types";
import { practice as marketStructure } from "./market-structure";
import { practice as liquidityBehavior } from "./liquidity-behavior";
import { practice as macroIndicators } from "./macro-indicators";
import { practice as policyRate } from "./policy-rate";
import { practice as biases } from "./biases";
import { practice as fomoImpulse } from "./fomo-impulse";
import { practice as riskPerTrade } from "./risk-per-trade";
import { practice as drawdownRuin } from "./drawdown-ruin";
import { practice as tradingPlan } from "./trading-plan";
import { practice as tradeJournal } from "./trade-journal";

/** AC-3 practice sets, one file per published topic. A new set = a new file + one line here + a line in catalog.ts. */
export const PRACTICE_SETS: readonly PracticeSet[] = [
  marketParticipants, orderTypes, marketStructure, liquidityBehavior, macroIndicators, policyRate,
  biases, fomoImpulse, riskPerTrade, drawdownRuin, tradingPlan, tradeJournal,
];
