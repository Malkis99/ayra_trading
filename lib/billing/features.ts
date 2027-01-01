import type { Plan } from "./entitlement";

type FeatureDefinition = { area: "trading" | "universe" | "academy"; minimumPlan: Plan; released: boolean };

/** Released describes current availability; a purchased tier alone cannot release a feature. */
export const billingFeatures = {
  journal: { area: "trading", minimumPlan: "Free", released: true },
  calendar: { area: "trading", minimumPlan: "Free", released: true },
  basicAnalytics: { area: "trading", minimumPlan: "Free", released: true },
  riskCalculator: { area: "trading", minimumPlan: "Free", released: true },
  character: { area: "universe", minimumPlan: "Free", released: true },
  dailyQuests: { area: "universe", minimumPlan: "Free", released: true },
  basicAcademy: { area: "academy", minimumPlan: "Free", released: true },
  advancedAnalytics: { area: "trading", minimumPlan: "Pro", released: false },
  expandedAccounts: { area: "trading", minimumPlan: "Pro", released: false },
  expandedImports: { area: "trading", minimumPlan: "Pro", released: false },
  tradeDna: { area: "trading", minimumPlan: "Pro", released: false },
  aiTradeReview: { area: "trading", minimumPlan: "Pro", released: false },
  aiWeeklyReview: { area: "trading", minimumPlan: "Pro", released: false },
  aiDiscipline: { area: "trading", minimumPlan: "Pro", released: false },
  newsIntelligence: { area: "trading", minimumPlan: "Pro", released: false },
  scanner: { area: "trading", minimumPlan: "Pro", released: false },
  backtesting: { area: "trading", minimumPlan: "Pro", released: false },
  authorQuests: { area: "universe", minimumPlan: "Pro", released: false },
  storyQuests: { area: "universe", minimumPlan: "Pro", released: false },
  characterBranches: { area: "universe", minimumPlan: "Pro", released: false },
  proCosmetics: { area: "universe", minimumPlan: "Pro", released: false },
  seasonalEvents: { area: "universe", minimumPlan: "Pro", released: false },
  advancedAcademy: { area: "academy", minimumPlan: "Pro", released: false },
  professionalAnalytics: { area: "trading", minimumPlan: "Elite", released: false },
  advancedScanner: { area: "trading", minimumPlan: "Elite", released: false },
  propTracker: { area: "trading", minimumPlan: "Elite", released: false },
  advancedBacktesting: { area: "trading", minimumPlan: "Elite", released: false },
  tradingCoach: { area: "trading", minimumPlan: "Elite", released: false },
  aiStrategyAnalysis: { area: "trading", minimumPlan: "Elite", released: false },
  customReports: { area: "trading", minimumPlan: "Elite", released: false },
  legendaryQuests: { area: "universe", minimumPlan: "Elite", released: false },
  eliteCosmetics: { area: "universe", minimumPlan: "Elite", released: false },
  eliteProfile: { area: "universe", minimumPlan: "Elite", released: false },
  fullAcademy: { area: "academy", minimumPlan: "Elite", released: false },
  earlyAccess: { area: "universe", minimumPlan: "Elite", released: false },
} as const satisfies Record<string, FeatureDefinition>;

export type BillingFeature = keyof typeof billingFeatures;
export type FeatureAccess = { entitled: boolean; allowed: boolean; reason: "available" | "upgrade_required" | "not_released" | "unknown_feature" };
const planRank: Record<Plan, number> = { Free: 0, Pro: 1, Elite: 2 };

export function featureAccess(plan: Plan, feature: string): FeatureAccess {
  if (!Object.prototype.hasOwnProperty.call(billingFeatures, feature)) {
    return { entitled: false, allowed: false, reason: "unknown_feature" };
  }
  const definition = billingFeatures[feature as BillingFeature];
  const entitled = planRank[plan] >= planRank[definition.minimumPlan];
  if (!entitled) return { entitled, allowed: false, reason: "upgrade_required" };
  if (!definition.released) return { entitled, allowed: false, reason: "not_released" };
  return { entitled, allowed: true, reason: "available" };
}

export function billingCapabilities(plan: Plan) {
  return Object.fromEntries((Object.keys(billingFeatures) as BillingFeature[]).map(feature => [feature, featureAccess(plan, feature)])) as Record<BillingFeature, FeatureAccess>;
}
