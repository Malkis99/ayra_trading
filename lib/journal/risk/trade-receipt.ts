import type { RiskContext } from "./engine";
import { buildRiskReceipt } from "./receipts";
import { canonicalRisk } from "./records";
import { RiskError } from "./model";
import { riskStore, riskScopeTicket } from "./store";
import type { RiskReceipt } from "./types";
import type { Trade } from "../types";
export type RiskTicket=ReturnType<typeof riskScopeTicket>;
export async function prepareTradeRisk(context:RiskContext,ticket:RiskTicket,warningsAcknowledged=false) {
 const row=await riskStore.read(ticket.space,ticket.active);
 const receipt=await buildRiskReceipt(row.bundle,context,new Date().toISOString(),()=>crypto.randomUUID());
 if(receipt&&!row.bundle.receipts.some(row=>row.id===receipt.id)){receipt.inputs.warningsAcknowledged=warningsAcknowledged;await riskStore.stageReceipt(ticket.space,receipt,ticket.active);}
 return receipt;
}
export function receiptMatchesTrade(receipt:RiskReceipt,trade:Trade):boolean {
 if(receipt.accountId!==trade.accountId||receipt.tradeId!==trade.id||trade.deletedAt)return false;
 const raw=receipt.inputs.trade;if(!raw||typeof raw!=="object"||Array.isArray(raw))return false;
 const inputs=raw as Record<string,unknown>;
 return Object.entries(inputs).every(([key,value])=>{
  const actual=trade[key as keyof Trade];const normalized=typeof actual==="number"&&!Number.isFinite(actual)?String(actual):actual??null;
  return canonicalRisk(normalized)===canonicalRisk(value);
 });
}
/** Finalize only after the actual Journal record matches captured inputs. A prepared intent is never a result. */
export async function finalizeTradeRisk(receipt:RiskReceipt,trade:Trade,ticket:RiskTicket){
 if(!receiptMatchesTrade(receipt,trade))throw new RiskError("historical");
 return riskStore.finishReceipt(ticket.space,receipt,ticket.active);
}
