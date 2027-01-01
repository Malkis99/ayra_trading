import { featureAccess, type BillingFeature } from "./features";
import type { Plan } from "./entitlement";
import seed from "@/content/universe/catalog.json";
import { validateCatalog, type CatalogEntry, type Palette } from "@/lib/universe/catalog.mjs";

export type MembershipStyle = { id: string; revision: number; feature: BillingFeature; names: { ru: string; en: string }; palette: Palette };

export function toMembershipStyle(entry: CatalogEntry): MembershipStyle | null {
  if (entry.kind !== "skin" || entry.definition.type !== "palette") return null;
  return { id: entry.id, revision: entry.revision, feature: entry.feature, names: entry.names, palette: entry.definition as Palette };
}

export const bundledMembershipStyles = validateCatalog(seed).flatMap(entry => {
  const style = toMembershipStyle(entry);
  return style ? [style] : [];
});

export function canWearMembershipStyle(plan: Plan, style: MembershipStyle): boolean {
  return featureAccess(plan, style.feature).allowed;
}
