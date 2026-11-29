import type { TradeSession } from "../types";

export const RISK_KINDS = ["tradeRisk", "dailyRisk", "weeklyRisk", "drawdown", "openRisk", "exposure", "openPositions", "dailyTrades", "lossStreak", "minRR", "instrumentRisk", "sessions", "weekdays", "pauseAfterSL", "lossStop", "checklist", "strategy", "bias", "emotionalEntry", "custom"] as const;
export type RiskKind = typeof RISK_KINDS[number];
export type RiskCategory = "capital" | "limits" | "discipline" | "strategy";
export type RiskState = "passed" | "violated" | "pending" | "insufficient" | "na";
export type RiskReaction = "warn" | "record" | "review" | "confirm";
export type RiskUnit = "money" | "percent" | "count" | "ratio" | "minutes";
export interface RiskRule {
  id: string; kind: RiskKind; category: RiskCategory; name: string; description: string; enabled: boolean;
  mode: "automatic" | "manual"; value?: number; unit?: RiskUnit; instrument?: string;
  sessions?: TradeSession[]; weekdays?: number[]; strategyIds?: string[]; scopeSessions?: TradeSession[];
  reaction: RiskReaction; [futureField: string]: unknown;
}
export interface RiskVersion {
  id: string; systemId: string; number: number; name: string; description: string; rules: RiskRule[]; createdAt: string;
  [futureField: string]: unknown;
}
export interface RiskSystem {
  id: string; name: string; description: string; template: boolean; archivedAt: string | null; versions: RiskVersion[];
  [futureField: string]: unknown;
}
export interface RiskAssignment {
  id: string; accountId: string; systemId: string | null; versionId: string | null; effectiveAt: string; sequence: number;
  [futureField: string]: unknown;
}
export type RiskReason = "manual" | "disabled" | "scope" | "missingRisk" | "incomparablePercent" | "incomparableCurrency" | "missingDate" | "missingPnl" | "missingPrices" | "missingSession" | "missingStrategy" | "unsupportedExposure" | "invalid" | "duplicate" | "noAssignment" | "beforeAssignment" | "checked" | "selfReport";
export interface RiskCheck {
  ruleId: string; state: RiskState; reason: RiskReason; actual?: number; limit?: number; unit?: RiskUnit;
  evidence?: Record<string, unknown>;
}
export interface RiskReceipt {
  id: string; accountId: string; tradeId: string; assignmentId: string; versionId: string; checkedAt: string; day: string;
  checks: RiskCheck[]; inputs: Record<string, unknown>; parentId?: string;
  [futureField: string]: unknown;
}
export interface RiskDay {
  id:string; accountId:string; date:string; timezone:string; currency:string; assignmentId:string; versionId:string;
  effectiveAt:string; sequence:number; overrides:Record<string,{value:number;unit:RiskUnit}>;
  copiedFrom?:string; [futureField:string]:unknown;
}
export interface RiskBundle {
  schemaVersion: 1; revision: number; systems: RiskSystem[]; assignments: RiskAssignment[]; receipts: RiskReceipt[];
  days?:RiskDay[];
  [futureField: string]: unknown;
}
export const emptyRiskBundle = (): RiskBundle => ({ schemaVersion: 1, revision: 0, systems: [], assignments: [], receipts: [] });
export const riskCategory = (kind: RiskKind): RiskCategory =>
  ["tradeRisk", "dailyRisk", "weeklyRisk", "drawdown", "openRisk", "exposure", "openPositions"].includes(kind) ? "capital" :
  ["dailyTrades", "lossStreak", "minRR", "instrumentRisk", "sessions", "weekdays"].includes(kind) ? "limits" : kind === "custom" ? "strategy" : "discipline";
export const manualKind = (kind: RiskKind) => ["checklist", "bias", "emotionalEntry", "custom"].includes(kind);
export const numberKind = (kind: RiskKind) => !["sessions", "weekdays", "strategy", "checklist", "bias", "emotionalEntry", "custom"].includes(kind);
export const riskUnit = (kind: RiskKind): RiskUnit => ["dailyTrades", "openPositions", "lossStreak", "lossStop"].includes(kind) ? "count" : kind === "minRR" ? "ratio" : kind === "pauseAfterSL" ? "minutes" : "money";
