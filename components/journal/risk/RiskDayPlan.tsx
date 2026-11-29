"use client";
import { useEffect,useState } from "react";
import { useApp } from "@/lib/context";
import { useJournal } from "@/lib/journal/context";
import { useGame } from "@/lib/game-context";
import { dayKeyInZone } from "@/lib/day-key";
import { useRisk } from "@/lib/journal/risk/use-risk";
import { assignedRisk,RiskError } from "@/lib/journal/risk/model";
import { dailyKind,planRiskSelection,saveRiskDay,stricterValue } from "@/lib/journal/risk/daily";
import type { RiskDay } from "@/lib/journal/risk/types";
import { Button } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { RiskReview } from "./RiskReview";
import styles from "./RiskManagement.module.css";
type View=ReturnType<typeof useRisk>;
export function RiskDayPlan({date,onConfigure,onSystem}:{date:string;onConfigure?:(id:string)=>void;onSystem?:(hasSystem:boolean)=>void}){
 const risk=useRisk(true);
 return <RiskDayAccounts key={risk.space} risk={risk} date={date} onConfigure={onConfigure} onSystem={onSystem}/>;
}
function RiskDayAccounts({risk,date,onConfigure,onSystem}:{risk:View;date:string;onConfigure?:(id:string)=>void;onSystem?:(hasSystem:boolean)=>void}){
 const {dict}=useApp(),{accounts,preferences}=useJournal();
 const [selected,setSelected]=useState(preferences.mainAccountId??"");
 useEffect(()=>{const restore=()=>{const id=new URL(window.location.href).searchParams.get("planAccount");if(id&&accounts.some(account=>account.id===id&&!account.deletedAt))setSelected(id);};restore();window.addEventListener("popstate",restore);return()=>window.removeEventListener("popstate",restore);},[accounts]);
 const selectAccount=(id:string)=>{setSelected(id);const url=new URL(window.location.href);url.searchParams.set("planAccount",id);window.history.replaceState(window.history.state,"",url.toString());};
 const account=accounts.find(account=>account.id===selected&&!account.deletedAt)??accounts.find(account=>!account.archivedAt&&!account.deletedAt);
 if(!account)return <p className={styles.muted}>{dict.risk.noAccounts}</p>;
 return <section className={styles.stack} data-testid="risk-day-plan">
  <div className={styles.bar}><h3>{dict.risk.daily.title}</h3><label className={styles.field}>{dict.risk.account}<select data-testid="risk-day-account" value={account.id} onChange={event=>selectAccount(event.target.value)}>{accounts.filter(account=>!account.deletedAt).map(account=><option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></label></div>
  <RiskDayEditor key={`${account.id}:${date}`} accountId={account.id} date={date} risk={risk} currency={account.currency} onConfigure={onConfigure} onSystem={onSystem}/>
  <RiskReview day={date} accountId={account.id}/>
 </section>;
}
function RiskDayEditor({accountId,date,risk,currency,onConfigure,onSystem}:{accountId:string;date:string;risk:View;currency:string;onConfigure?:(id:string)=>void;onSystem?:(hasSystem:boolean)=>void}){
 const {dict}=useApp(),t=dict.risk,d=t.daily,{gameState}=useGame();
 const bundle=risk.row?.bundle,timezone=gameState.profile?.timezone||"UTC",now=new Date().toISOString();
 const pinned=bundle?planRiskSelection(bundle,accountId,date,timezone,now):null;
 const current=bundle?assignedRisk(bundle,accountId,now):null;
 const [rebound,setRebound]=useState(false),[values,setValues]=useState<Record<string,string>>({}),[dirty,setDirty]=useState(false),[baseRevision,setBaseRevision]=useState<number|null>(null),[message,setMessage]=useState(""),[copiedFrom,setCopiedFrom]=useState<string|undefined>(),[confirm,setConfirm]=useState<null|{text:string;run:()=>void}>(null);
 const selected=rebound&&current?{...current,saved:null}:pinned;
 const hasSystem=!!selected;
 useEffect(()=>{onSystem?.(hasSystem);},[hasSystem,onSystem]);
 const chosenTimezone=selected?.saved?.timezone??timezone;
 const chosenCurrency=selected?.saved?.currency??currency;
 const historical=date<dayKeyInZone(new Date(now),chosenTimezone);
 const activeChanged=!!pinned?.saved&&date===dayKeyInZone(new Date(now),timezone)&&(pinned.assignment.id!==current?.assignment.id||pinned.saved.currency!==currency);
 const readonly=historical||(activeChanged&&!rebound);
 const resetDraft=()=>{setValues(Object.fromEntries(Object.entries(pinned?.saved?.overrides??{}).map(([id,cap])=>[id,String(cap.value)])));setDirty(false);setBaseRevision(bundle?.revision??null);setCopiedFrom(undefined);setRebound(false);setMessage("");};
 useEffect(()=>{if(!dirty){setValues(Object.fromEntries(Object.entries(pinned?.saved?.overrides??{}).map(([id,cap])=>[id,String(cap.value)])));setBaseRevision(bundle?.revision??null);}},[bundle?.revision,pinned?.saved,dirty]);
 if(!bundle)return <p role={risk.error?"alert":"status"}>{risk.error?t.readOnly:t.loading}</p>;
 const fields=selected?.version.rules.filter(dailyKind)??[];
 const invalid=fields.some(rule=>{const text=values[rule.id];if(!text?.trim())return false;const value=Number(text);return !Number.isFinite(value)||value<0||value>Number.MAX_SAFE_INTEGER||(rule.kind==="dailyTrades"&&!Number.isInteger(value))||stricterValue(rule,value)!==value;});
 const save=async()=>{
  if(!selected||readonly||invalid)return;
  const overrides:RiskDay["overrides"]={};for(const rule of fields)if(values[rule.id]?.trim())overrides[rule.id]={value:Number(values[rule.id]),unit:rule.unit!};
  setMessage("");
  try{if(baseRevision!==bundle.revision)throw new RiskError("conflict");await risk.change(document=>saveRiskDay(document,{accountId,date,timezone:chosenTimezone,currency:chosenCurrency,assignmentId:selected.assignment.id,versionId:selected.version.id,overrides,...(copiedFrom?{copiedFrom}:{})},new Date().toISOString(),()=>crypto.randomUUID()));setDirty(false);setRebound(false);setMessage(t.saved);}
  catch(error){setMessage(error instanceof RiskError&&error.code==="conflict"?t.conflict:error instanceof RiskError&&error.code==="invalid"?d.weakening:t.error);}
 };
 const previous=selected?(bundle.days??[]).filter(day=>day.accountId===accountId&&day.date<date&&day.versionId===selected.version.id&&day.currency===chosenCurrency).sort((a,b)=>b.date.localeCompare(a.date)||b.sequence-a.sequence)[0]:undefined;
 return <div className={`${styles.panel} ${styles.stack}`}>
  <div className={styles.bar}><h4>{d.system}</h4><b className={styles.name}>{selected?.version.name??t.noSystem}</b>{selected&&<span className={styles.muted}>{t.pinned} {selected.version.number}</span>}{onConfigure&&<Button variant="ghost" onClick={()=>onConfigure(accountId)}>{d.configure}</Button>}</div>
  {!selected?<p className={styles.muted}>{d.invite}</p>:<>
   <p className={styles.muted}>{d.base} · {d.help}</p>
   <p className={styles.muted}>{date} · {chosenTimezone}{selected.saved?` · ${d.record} ${selected.saved.sequence}`:""}</p>
   {historical&&<p className={styles.warning}>{d.historical}</p>}
   {activeChanged&&!rebound&&<div className={styles.warning}><p>{d.changed}</p><Button variant="secondary" disabled={!current} onClick={()=>setConfirm({text:d.rebaseConfirm,run:()=>{setRebound(true);setValues({});setDirty(true);setBaseRevision(bundle.revision);setCopiedFrom(undefined);}})}>{d.rebase}</Button></div>}
   {!fields.length&&<p className={styles.muted}>{d.noNumeric}</p>}
   {fields.map(rule=>{const text=values[rule.id]??"",value=text.trim()?Number(text):rule.value!,effective=Number.isFinite(value)&&value>=0?stricterValue(rule,value):rule.value!;return <div className={styles.rule} key={rule.id} data-testid={`risk-day-rule-${rule.kind}`}>
    <b className={styles.name}>{rule.name||t.kinds[rule.kind]}</b><div className={styles.grid}>
     <div><span className={styles.muted}>{d.base}</span><p data-testid="risk-base">{rule.value} {rule.unit==="money"?chosenCurrency:rule.unit?t.units[rule.unit]:""}</p></div>
     <label className={styles.field}>{d.extra}<input data-testid={`risk-day-${rule.id}`} aria-label={`${t.kinds[rule.kind]} · ${d.extra}`} type="number" min={rule.kind==="minRR"?rule.value:0} max={rule.kind==="minRR"?undefined:rule.value} step={rule.unit==="count"?1:"any"} value={text} placeholder="—" disabled={readonly||risk.busy} onChange={event=>{setValues(old=>({...old,[rule.id]:event.target.value}));setDirty(true);setMessage("");}}/></label>
     <div><span className={styles.muted}>{d.effective}</span><p data-testid="risk-effective">{effective} {rule.unit==="money"?chosenCurrency:rule.unit?t.units[rule.unit]:""}</p></div>
    </div></div>;})}
   {selected.version.rules.some(rule=>rule.kind==="dailyRisk")&&<p className={styles.muted}>{d.moneyHelp}</p>}
   <p role="status" data-testid="risk-day-status" className={styles.warning}>{invalid?d.weakening:risk.busy?t.loading:message|| (dirty?d.pending:selected.saved?t.saved:d.base)}</p>
   <p className={styles.muted}>{risk.row?.conflict?t.conflict:risk.cloud==="unavailable"?t.cloudUnavailable:!risk.cloudActive?t.local:risk.row?.pending.length?t.pending:risk.cloud==="synced"?t.synced:t.local}</p>
   {!readonly&&<div className={styles.actions}><Button disabled={invalid||risk.busy||!dirty} onClick={()=>void save()}>{d.save}</Button><Button variant="secondary" disabled={!previous||risk.busy} onClick={()=>setConfirm({text:d.copyConfirm,run:()=>{setValues(Object.fromEntries(Object.entries(previous!.overrides).map(([id,cap])=>[id,String(cap.value)])));setCopiedFrom(previous!.id);setDirty(true);setMessage("");}})}>{d.copy}</Button><Button variant="secondary" disabled={risk.busy} onClick={()=>setConfirm({text:d.reloadConfirm,run:resetDraft})}>{d.reload}</Button></div>}
   <p className={styles.muted}>{d.copyHelp}</p>
  </>}
  <ConfirmDialog isOpen={!!confirm} title={t.title} description={confirm?.text} confirmLabel={t.confirm} cancelLabel={t.cancel} onCancel={()=>setConfirm(null)} onConfirm={()=>{const run=confirm?.run;setConfirm(null);run?.();}}/>
 </div>;
}
