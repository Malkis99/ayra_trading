export type CatalogKind = "character" | "skin" | "equipment" | "animation" | "background" | "title" | "quest" | "campaign" | "event";
export type Palette = { type: "palette"; top: string; bottom: string; shoes: string; accent: string };
export type CatalogEntry = { id: string; revision: number; kind: CatalogKind; feature: import("../billing/features").BillingFeature; names: { ru: string; en: string }; definition: Record<string, unknown> };
export function validateContentEntry(entry: unknown): CatalogEntry;
export function validateCatalog(manifest: unknown): CatalogEntry[];

export declare const catalogKinds: readonly CatalogKind[];
export function featuresForKind(kind: CatalogKind): import("../billing/features").BillingFeature[];
