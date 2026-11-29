import type { RiskBundle, RiskReceipt, RiskState } from "./types";
import { assignedRisk, parseRiskBundle, RiskError } from "./model";
import { evaluateRisk, type RiskContext } from "./engine";
import { canonicalRisk } from "./records";
import { dayKeyInZone } from "@/lib/day-key";
import type { Trade } from "../types";
import { dayForEntry } from "./daily";

const inputFields = ["id","accountId","instrument","direction","status","openedAt","closedAt","pnlMoney","riskAmount","riskPercent","entryPrice","stopLoss","takeProfit","session","strategyId","strategyVersion","outcome","deletedAt"] as const;
function snapshot(trade: Trade): Record<string,unknown> {
  return Object.fromEntries(inputFields.map(key => { const value=trade[key]; return [key,typeof value === "number" && !Number.isFinite(value) ? String(value) : value ?? null]; }));
}
/** Capture inputs before the asynchronous digest. The evaluator itself remains pure. */
export async function buildRiskReceipt(bundle: RiskBundle, context: RiskContext, now: string, uuid: () => string): Promise<RiskReceipt | null> {
  const selected=assignedRisk(bundle,context.account.id,context.trade.openedAt);
  if(!selected) return null; // old trades get no fabricated rule history
  if(!Number.isFinite(Date.parse(now))) throw new RiskError("invalid");
  const frozen=structuredClone(context);
  frozen.daily=dayForEntry(bundle,frozen.account.id,frozen.trade.openedAt);
  if(frozen.daily)frozen.timezone=frozen.daily.timezone;
  const previous=latestRiskReceipts(bundle,frozen.account.id).filter(row=>row.tradeId===frozen.trade.id&&row.versionId===selected.version.id).at(-1);
  if(previous&&canonicalRisk(previous.inputs.trade)===canonicalRisk(snapshot(frozen.trade)))return structuredClone(previous);
  const source=[...frozen.trades.filter(trade=>trade.accountId===frozen.account.id&&trade.id!==frozen.trade.id),frozen.trade].map(snapshot).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonicalRisk(source)));
  const sourceSha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
  const inputs={trade:snapshot(frozen.trade),timezone:frozen.timezone,dayLimits:structuredClone(frozen.daily??null),sourceCount:source.length,sourceSha256,basis:"journalEntryTime"};
  if(previous){const {warningsAcknowledged:_ack,...oldInputs}=previous.inputs;if(canonicalRisk(oldInputs)===canonicalRisk(inputs))return structuredClone(previous);}
  return {
    id:uuid(),accountId:frozen.account.id,tradeId:frozen.trade.id,assignmentId:selected.assignment.id,versionId:selected.version.id,
    checkedAt:now,day:dayKeyInZone(new Date(frozen.trade.openedAt),frozen.timezone),checks:evaluateRisk(selected.version,frozen),
    inputs,...(previous?{parentId:previous.id}:{}),
  };
}
export function appendRiskReceipt(bundle: RiskBundle, receipt: RiskReceipt): RiskBundle {
  const existing=bundle.receipts.find(row=>row.id===receipt.id);
  if(existing) { if(canonicalRisk(existing)!==canonicalRisk(receipt)) throw new RiskError("historical"); return bundle; }
  return parseRiskBundle({...bundle,receipts:[...bundle.receipts,structuredClone(receipt)]});
}
export function confirmRiskRule(bundle: RiskBundle, receiptId: string, ruleId: string, state: Extract<RiskState,"passed"|"violated"|"na">, now: string, uuid: () => string): RiskBundle {
  const receipt=bundle.receipts.find(row=>row.id===receiptId);
  if(!receipt || !Number.isFinite(Date.parse(now)) || Date.parse(now)<Date.parse(receipt.checkedAt)) throw new RiskError("invalid");
  if(bundle.receipts.some(row=>row.parentId===receiptId))throw new RiskError("conflict");
  const rule=bundle.systems.flatMap(system=>system.versions).find(version=>version.id===receipt.versionId)?.rules.find(rule=>rule.id===ruleId);
  if(!rule || rule.mode!=="manual" || !receipt.checks.some(check=>check.ruleId===ruleId)) throw new RiskError("invalid");
  // An explicit self-report creates a new immutable event; it never changes the original check or auto result.
  const next:RiskReceipt={...receipt,id:uuid(),parentId:receipt.id,checkedAt:now,checks:receipt.checks.map(check=>check.ruleId===ruleId ? {...check,state,reason:"selfReport",evidence:{...check.evidence,reportedAt:now}} : check)};
  return appendRiskReceipt(bundle,next);
}
export function latestRiskReceipts(bundle: RiskBundle, accountId: string, day?: string): RiskReceipt[] {
  const applicable=bundle.receipts.filter(row=>row.accountId===accountId && (!day || row.day===day));
  const superseded=new Set(applicable.map(row=>row.parentId).filter(Boolean));
  return applicable.filter(row=>!superseded.has(row.id));
}
