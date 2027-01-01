import { featureAccess, type BillingFeature } from "./features";
import type { Plan } from "./entitlement";

export const membershipStyles = {
  pro: { feature: "proCosmetics", top: "#50348f", bottom: "#302448", shoes: "#b8a4e6", accent: "#a38ad1" },
  elite: { feature: "eliteCosmetics", top: "#241d36", bottom: "#161320", shoes: "#aa8741", accent: "#d6a94a" },
} as const satisfies Record<string, { feature: BillingFeature; top: string; bottom: string; shoes: string; accent: string }>;

export type MembershipStyle = keyof typeof membershipStyles;

export function isMembershipStyle(value: string | null): value is MembershipStyle {
  return value !== null && Object.prototype.hasOwnProperty.call(membershipStyles, value);
}

export function canWearMembershipStyle(plan: Plan, style: MembershipStyle): boolean {
  return featureAccess(plan, membershipStyles[style].feature).allowed;
}
