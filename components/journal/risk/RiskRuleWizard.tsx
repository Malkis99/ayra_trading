"use client";
import { useState } from "react";
import { useApp } from "@/lib/context";
import { Modal, Button } from "@/components/ui";
import { manualKind,numberKind,riskCategory,riskUnit,RISK_KINDS,type RiskCategory,type RiskKind,type RiskRule } from "@/lib/journal/risk/types";
import { validateRiskRule } from "@/lib/journal/risk/model";
import { useJournal } from "@/lib/journal/context";
import type { TradeSession } from "@/lib/journal/types";
import styles from "./RiskManagement.module.css";
const sessions:TradeSession[]=["asia","london","newyork","overlap","other"];
export function RiskRuleWizard({initial,onSave,onClose}:{initial?:RiskRule;onSave:(rule:RiskRule)=>void;onClose:()=>void}){
 const {dict}=useApp(),t=dict.risk,{strategies}=useJournal();
 const [step,setStep]=useState(0),[category,setCategory]=useState<RiskCategory>(initial?.category??"capital"),[rule,setRule]=useState<RiskRule>(initial??{id:crypto.randomUUID(),kind:"tradeRisk",category:"capital",name:"",description:"",enabled:true,mode:"automatic",unit:"percent",reaction:"warn"}),[error,setError]=useState(false);
 const patch=(value:Partial<RiskRule>)=>{setRule(old=>({...old,...value}));setError(false);};
 const changeKind=(kind:RiskKind)=>setRule(old=>({id:old.id,kind,category:kind==="custom"?category:riskCategory(kind),name:"",description:"",enabled:old.enabled,mode:manualKind(kind)?"manual":"automatic",unit:riskUnit(kind),reaction:old.reaction}));
 const steps=[t.category,t.kind,t.value,t.scope,t.reaction];
 return <Modal isOpen onClose={onClose} title={`${t.addRule} · ${step+1}/5`} closeLabel={t.cancel} size="md"><div className={styles.stack}>
  <p className={styles.muted}>{steps[step]}</p>
  {step===0&&<div className={styles.stack}>{(Object.keys(t.categories) as RiskCategory[]).map(key=><Button key={key} variant="secondary" aria-pressed={category===key} onClick={()=>{setCategory(key);const kind=RISK_KINDS.find(kind=>riskCategory(kind)===key)??"custom";setRule(old=>({...old,kind,category:key,name:"",description:"",mode:manualKind(kind)?"manual":"automatic",value:undefined,unit:riskUnit(kind)}));}}>{t.categories[key]}</Button>)}</div>}
  {step===1&&<label className={styles.field}>{t.kind}<select value={rule.kind} onChange={event=>changeKind(event.target.value as RiskKind)}>{RISK_KINDS.filter(kind=>riskCategory(kind)===category||(kind==="custom"&&category==="discipline")).map(kind=><option key={kind} value={kind}>{t.kinds[kind]}</option>)}</select></label>}
  {step===2&&<>
   <label className={styles.field}>{t.name}<input maxLength={160} value={rule.name} placeholder={t.kinds[rule.kind]} onChange={event=>patch({name:event.target.value})}/></label>
   <label className={styles.field}>{t.description}<textarea maxLength={1000} value={rule.description} onChange={event=>patch({description:event.target.value})}/></label>
   {numberKind(rule.kind)&&<div className={styles.grid}><label className={styles.field}>{t.value}<input type="number" min="0" step={rule.unit==="count"?"1":"any"} value={rule.value??""} onChange={event=>patch({value:event.target.value===""?undefined:event.target.valueAsNumber})}/></label><label className={styles.field}>{t.unit}<select value={rule.unit} disabled={!["tradeRisk","instrumentRisk"].includes(rule.kind)} onChange={event=>patch({unit:event.target.value as RiskRule["unit"]})}>{(Object.keys(t.units) as NonNullable<RiskRule["unit"]>[]).filter(unit=>["tradeRisk","instrumentRisk"].includes(rule.kind)?["money","percent"].includes(unit):unit===riskUnit(rule.kind)).map(unit=><option key={unit} value={unit}>{t.units[unit]}</option>)}</select></label></div>}
   {rule.kind==="instrumentRisk"&&<label className={styles.field}>{t.instrument}<input value={rule.instrument??""} onChange={event=>patch({instrument:event.target.value.toUpperCase()})}/></label>}
   {rule.kind==="weekdays"&&<fieldset><legend className={styles.muted}>{t.days}</legend><div className={styles.actions}>{Array.from({length:7},(_,day)=><button key={day} className="btn-ghost" aria-pressed={rule.weekdays?.includes(day)??false} onClick={()=>patch({weekdays:rule.weekdays?.includes(day)?rule.weekdays.filter(value=>value!==day):[...(rule.weekdays??[]),day]})}>{day}</button>)}</div></fieldset>}
   {rule.kind==="strategy"&&<fieldset><legend>{t.kinds.strategy}</legend>{strategies.filter(strategy=>!strategy.archivedAt).map(strategy=><label key={strategy.id} className={styles.bar}><input type="checkbox" checked={rule.strategyIds?.includes(strategy.id)??false} onChange={event=>patch({strategyIds:event.target.checked?[...(rule.strategyIds??[]),strategy.id]:rule.strategyIds?.filter(id=>id!==strategy.id)})}/>{strategy.name}</label>)}</fieldset>}
   <p className={styles.warning}>{manualKind(rule.kind)?t.manual:t.automatic} · {t.previewHelp}</p>
  </>}
  {((step===2&&rule.kind==="sessions")||step===3)&&<fieldset><legend>{step===3?t.scope:t.session}</legend><p className={styles.muted}>{step===3?t.all:t.kinds.sessions}</p>{sessions.map(session=>{const field=step===3?"scopeSessions":"sessions";return <label key={session} className={styles.bar}><input type="checkbox" checked={rule[field]?.includes(session)??false} onChange={event=>patch({[field]:event.target.checked?[...(rule[field]??[]),session]:rule[field]?.filter(value=>value!==session)})}/>{dict.journal.sessions[session]}</label>;})}</fieldset>}
  {step===4&&<label className={styles.field}>{t.reaction}<select value={rule.reaction} onChange={event=>patch({reaction:event.target.value as RiskRule["reaction"]})}>{Object.entries(t.reactions).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
  {error&&<p role="alert" className={styles.bad}>{t.error}</p>}
  <div className={styles.actions}><Button variant="secondary" onClick={()=>step?setStep(step-1):onClose()}>{step?t.previous:t.cancel}</Button><Button onClick={()=>{if(step<4){setStep(step+1);return;}try{validateRiskRule(rule);onSave(rule);}catch{setError(true);}}}>{step===4?t.finish:t.next}</Button></div>
 </div></Modal>;
}
