"use client";
import { useState } from "react";
import { useApp } from "@/lib/context";
import { useJournal } from "@/lib/journal/context";
import { useGame } from "@/lib/game-context";
import { assignedRisk } from "@/lib/journal/risk/model";
import { useRisk } from "@/lib/journal/risk/use-risk";
import { confirmRiskRule,latestRiskReceipts } from "@/lib/journal/risk/receipts";
import { finalizeTradeRisk,receiptMatchesTrade } from "@/lib/journal/risk/trade-receipt";
import { riskScopeTicket } from "@/lib/journal/risk/store";
import type { RiskState } from "@/lib/journal/risk/types";
import { RiskChecks } from "./RiskChecks";
import { planRiskSelection } from "@/lib/journal/risk/daily";
import styles from "./RiskManagement.module.css";
export function RiskReview({day,compact=false,onConfigure,accountId}:{day?:string;compact?:boolean;onConfigure?:(accountId:string)=>void;accountId?:string}){
 const risk=useRisk();
 return <RiskReviewInner key={risk.space} risk={risk} day={day} compact={compact} onConfigure={onConfigure} accountId={accountId}/>;
}
function RiskReviewInner({risk,day,compact,onConfigure,accountId}:{risk:ReturnType<typeof useRisk>;day?:string;compact:boolean;onConfigure?:(accountId:string)=>void;accountId?:string}){
 const {dict}=useApp(),t=dict.risk,{accounts,trades}=useJournal(),{gameState}=useGame();
 const [selected,setSelected]=useState(""),[failure,setFailure]=useState(false);
 const bundle=risk.row?.bundle;
 if(!bundle?.systems.length)return null;
 const available=accounts.filter(account=>bundle.assignments.some(row=>row.accountId===account.id));
 const account=accountId?available.find(account=>account.id===accountId):available.find(account=>account.id===selected)??available[0];
 if(!account)return null;
 const timezone=gameState.profile?.timezone||"UTC";
 const pinned=day?planRiskSelection(bundle,account.id,day,timezone,new Date().toISOString()):assignedRisk(bundle,account.id,new Date().toISOString());
 const receipts=latestRiskReceipts(bundle,account.id,day),counts={passed:0,violated:0,pending:0,insufficient:0,na:0};
 receipts.forEach(receipt=>receipt.checks.forEach(check=>counts[check.state]++));
 const intents=(risk.row?.receiptIntents??[]).filter(receipt=>receipt.accountId===account.id);
 const confirm=async(receiptId:string,ruleId:string,state:Extract<RiskState,"passed"|"violated"|"na">)=>{
  setFailure(false);try{await risk.change(current=>confirmRiskRule(current,receiptId,ruleId,state,new Date().toISOString(),()=>crypto.randomUUID()));}catch{setFailure(true);}
 };
 return <section className={`${styles.panel} ${styles.stack}`} data-testid={compact?"risk-summary":"risk-review"}>
  <div className={styles.bar}><h4>{compact?t.summary:t.review}</h4>{!accountId&&<label className={styles.field}>{t.account}<select value={account.id} onChange={event=>setSelected(event.target.value)}>{available.map(account=><option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></label>}</div>
  <p className={styles.muted}>{pinned?`${pinned.version.name} · ${t.pinned} ${pinned.version.number} · ${pinned.version.rules.filter(rule=>rule.enabled).length} ${t.ruleCount}`:t.noSystem}</p>
  {onConfigure&&<button className="btn-ghost p-2 text-xs" onClick={()=>onConfigure(account.id)}>{t.configure}</button>}
  <div className={styles.bar}>{(Object.keys(counts) as RiskState[]).map(state=><span key={state} className={state==="violated"?styles.bad:styles.muted}>{t.states[state]}: {counts[state]}</span>)}</div>
  {!receipts.length&&<p className={styles.muted}>{t.noHistory}</p>}
  {failure&&<p role="alert" className={styles.bad}>{t.conflict}</p>}
  {intents.map(receipt=>{const trade=trades.find(trade=>trade.id===receipt.tradeId);return <div key={receipt.id} className={styles.warning}><p>{t.receiptFailed} · {receipt.tradeId}</p><button className="btn-ghost p-2" disabled={!trade||!receiptMatchesTrade(receipt,trade)} onClick={()=>{if(!trade)return;setFailure(false);void finalizeTradeRisk(receipt,trade,riskScopeTicket()).catch(()=>setFailure(true));}}>{t.retryReceipt}</button></div>;})}
  {!compact&&<><p className={styles.muted}>{t.planHelp}</p>{pinned&&<details><summary>{t.personal} · {pinned.version.rules.filter(rule=>rule.enabled).length}</summary><ul className={styles.stack}>{pinned.version.rules.filter(rule=>rule.enabled).map(rule=><li className={styles.rule} key={rule.id}><b className={styles.name}>{rule.name||t.kinds[rule.kind]}</b><span className={styles.muted}>{rule.value??"—"} {rule.unit?t.units[rule.unit]:""} · {rule.mode==="manual"?t.manual:t.automatic} · {t.reactions[rule.reaction]}</span></li>)}</ul></details>}<div className={styles.scroll}>{receipts.map(receipt=>{
   const version=bundle.systems.flatMap(system=>system.versions).find(version=>version.id===receipt.versionId);if(!version)return null;
   return <details key={receipt.id} className={styles.rule}><summary><span className={styles.name}>{trades.find(trade=>trade.id===receipt.tradeId)?.instrument??receipt.tradeId} · {receipt.day} · {version.name} · {version.number}</span></summary><p className={styles.muted}>{t.checkedAt}: <time>{receipt.checkedAt}</time></p><RiskChecks checks={receipt.checks} rules={version.rules}/>{version.rules.filter(rule=>rule.enabled&&rule.mode==="manual").map(rule=><fieldset className={styles.rule} key={rule.id}><legend>{rule.name||t.kinds[rule.kind]} · {t.selfReport}</legend><div className={styles.actions}>{(["passed","violated","na"] as const).map(state=><button className="btn-ghost" key={state} disabled={risk.busy} onClick={()=>void confirm(receipt.id,rule.id,state)}>{t.states[state]}</button>)}</div></fieldset>)}<details><summary>{t.source}</summary><pre className="whitespace-pre-wrap break-all text-xs text-mu">{JSON.stringify(receipt.inputs,null,2)}</pre></details></details>;
  })}</div></>}
 </section>;
}
