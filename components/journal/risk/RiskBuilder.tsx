"use client";
import { useState } from "react";
import { useApp } from "@/lib/context";
import { useJournal } from "@/lib/journal/context";
import { Button } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { assignedRisk,assignRisk,saveRiskSystem,RiskError } from "@/lib/journal/risk/model";
import { useRisk } from "@/lib/journal/risk/use-risk";
import { downloadRisk,mergeRiskImport } from "@/lib/journal/risk/transfer";
import type { RiskRule,RiskSystem,RiskCategory } from "@/lib/journal/risk/types";
import { RiskRuleWizard } from "./RiskRuleWizard";
import styles from "./RiskManagement.module.css";
type RiskView=ReturnType<typeof useRisk>;
const localMinute=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export function RiskBuilder({accountId,onBack}:{accountId:string;onBack:()=>void}){
 const risk=useRisk(true);
 return <RiskBuilderEditor key={risk.space} risk={risk} accountId={accountId} onBack={onBack}/>;
}
function RiskBuilderEditor({risk,accountId,onBack}:{risk:RiskView;accountId:string;onBack:()=>void}){
 const {dict}=useApp(),t=dict.risk,{accounts,trades}=useJournal();
 const [id,setId]=useState<string|null>(null),[name,setName]=useState(""),[description,setDescription]=useState(""),[rules,setRules]=useState<RiskRule[]>([]),[template,setTemplate]=useState(false),[draftRevision,setDraftRevision]=useState<number|null>(null);
 const [wizard,setWizard]=useState<RiskRule|"new"|null>(null),[category,setCategory]=useState<RiskCategory>("capital"),[confirm,setConfirm]=useState<null|{text:string;run:()=>void}>(null),[message,setMessage]=useState("");
 const [versionId,setVersionId]=useState(""),[targets,setTargets]=useState([accountId]),[effective,setEffective]=useState("");
 const row=risk.row,bundle=row?.bundle,system=bundle?.systems.find(system=>system.id===id);
 const select=(system?:RiskSystem,number?:number)=>{
  const version=number?system?.versions.find(version=>version.number===number):system?.versions.at(-1);
  setId(system?.id??null);setName(version?.name??"");setDescription(version?.description??"");setRules(structuredClone(version?.rules??[]));setTemplate(system?.template??false);setDraftRevision(bundle?.revision??null);setMessage("");
 };
 const run=async(action:()=>Promise<unknown>)=>{setMessage("");try{await action();setMessage(t.saved);}catch(error){setMessage(error instanceof RiskError&&error.code==="conflict"?t.conflict:t.error);}};
 const save=()=>run(async()=>{
  if(!bundle||draftRevision!==bundle.revision)throw new RiskError("conflict");
  const next=await risk.change(current=>saveRiskSystem(current,id,name,description,rules,template,new Date().toISOString(),()=>crypto.randomUUID()));
  const saved=id?next.bundle.systems.find(system=>system.id===id)!:next.bundle.systems.at(-1)!;
  setId(saved.id);setDraftRevision(next.bundle.revision);setVersionId(saved.versions.at(-1)!.id);
 });
 const assign=(value:string|null)=>run(async()=>{
  const now=new Date().toISOString(),at=effective?new Date(effective).toISOString():now;
  if(!targets.length||targets.some(id=>!accounts.some(account=>account.id===id&&!account.deletedAt)))throw new RiskError("invalid");
  await risk.change(current=>targets.reduce((document,target)=>assignRisk(document,target,value,at,now,()=>crypto.randomUUID()),current));
 });
 const reorder=(index:number,offset:number)=>setRules(old=>{const next=[...old];[next[index],next[index+offset]]=[next[index+offset],next[index]];return next;});
 const pinned=bundle?assignedRisk(bundle,accountId,new Date().toISOString()):null;
 return <section className={styles.stack} data-testid="risk-builder">
  <div className={styles.bar}><Button variant="ghost" onClick={onBack}>{t.back}</Button><h3>{t.title}</h3><span className={styles.muted}>{accounts.find(account=>account.id===accountId)?.name}</span></div>
  <div className={styles.panel}><div className={styles.bar}><b>{pinned?.version.name??t.noSystem}</b><span className={styles.muted}>{pinned?`${t.pinned} ${pinned.version.number} · ${pinned.version.rules.filter(rule=>rule.enabled).length} ${t.ruleCount}`:""}</span></div><p className={styles.muted}>{t.propHelp}</p><p role="status" className={styles.status}>{!row?t.loading:row.conflict?t.conflict:risk.busy?t.loading:risk.error?t.error:!risk.cloudActive?t.local:risk.cloud==="unavailable"?t.cloudUnavailable:risk.cloud==="synced"&&!row.pending.length?t.synced:row.pending.length?t.pending:t.local}</p>
   {(risk.cloud==="error"||!["synced","syncing","local","unavailable"].includes(risk.cloud))&&<p role="alert" className={styles.warning}>{t.cloudHelp}</p>}
   <div className={styles.actions}><Button variant="secondary" disabled={!row||!risk.cloudActive} onClick={()=>void risk.sync()}>{t.sync}</Button><Button variant="secondary" disabled={!row} onClick={()=>row&&downloadRisk({bundle:row.bundle,backups:row.backups,receiptIntents:row.receiptIntents??[]})}>{t.export}</Button>{row?.conflict&&<Button variant="secondary" onClick={()=>setConfirm({text:t.takeCloud,run:()=>void risk.acceptCloud()})}>{t.takeCloud}</Button>}</div>
   {!!row?.backups.length&&<details><summary>{t.backups}</summary>{row.backups.map((backup,index)=><button key={index} className="btn-ghost p-2" onClick={()=>downloadRisk(backup)}>{t.export} · {index+1}</button>)}</details>}
   {row&&<label className={styles.field}>{t.import}<input type="file" accept="application/json,.json" onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(!file)return;void run(async()=>{const ticketSpace=risk.space;const raw:unknown=JSON.parse(await file.text());if(!raw||typeof raw!=="object")throw new RiskError("invalid");const document="bundle" in raw?raw.bundle:raw;setConfirm({text:t.importConfirm,run:()=>void run(()=>risk.change(current=>{if(ticketSpace!==risk.space)throw new RiskError("scope");return mergeRiskImport(current,document,accounts.map(account=>account.id),trades.map(trade=>trade.id));}))});});}}/><small>{t.importHelp}</small></label>}
  </div>
  {risk.error&&!row?<p role="alert">{t.readOnly}</p>:row&&<div className={styles.workspace}>
   <aside className={`${styles.panel} ${styles.library}`} aria-label={t.systems}><h4>{t.systems}</h4><Button onClick={()=>select()}>{t.create}</Button>{bundle!.systems.map(item=><button key={item.id} className={`btn-ghost p-2 ${id===item.id?styles.selected:""}`} onClick={()=>select(item)}>{item.name}<small className={styles.muted}> · {item.versions.at(-1)?.number}{item.template?` · ${t.template}`:""}{item.archivedAt?` · ${t.archiveTag}`:""}</small></button>)}</aside>
   <div className={styles.stack}>
    <div className={`${styles.panel} ${styles.stack}`}>
     <label className={styles.field}>{t.name}<input data-testid="risk-system-name" maxLength={160} value={name} onChange={event=>{if(draftRevision===null)setDraftRevision(bundle!.revision);setName(event.target.value);}}/></label>
     <label className={styles.field}>{t.description}<textarea maxLength={1000} value={description} onChange={event=>setDescription(event.target.value)}/></label>
     <label className={styles.bar}><input type="checkbox" checked={template} onChange={event=>setTemplate(event.target.checked)}/>{t.template}</label>
     <div className={styles.bar}>{(Object.keys(t.categories) as RiskCategory[]).map(key=><button key={key} className={`btn-ghost p-2 ${category===key?styles.selected:""}`} aria-pressed={category===key} onClick={()=>setCategory(key)}>{t.categories[key]}</button>)}</div>
     <div className={styles.actions}><Button variant="secondary" disabled={!!system?.archivedAt} onClick={()=>{if(draftRevision===null)setDraftRevision(bundle!.revision);setWizard("new");}}>{t.addRule}</Button></div>
     {rules.map((rule,index)=>rule.category!==category?null:<div key={rule.id} className={styles.rule}><div className={styles.bar}><label className={styles.bar}><input type="checkbox" checked={rule.enabled} onChange={event=>setRules(old=>old.map(row=>row.id===rule.id?{...row,enabled:event.target.checked}:row))}/><b className={styles.name}>{rule.name||t.kinds[rule.kind]}</b></label><span className={styles.muted}>{rule.mode==="manual"?t.manual:t.automatic} · {rule.value??""} {rule.unit?t.units[rule.unit]:""}</span></div><p className={styles.muted}>{rule.description} · {t.reactions[rule.reaction]}</p><div className={styles.actions}><button className="btn-ghost" onClick={()=>setWizard(rule)}>{t.edit}</button><button className="btn-ghost" disabled={!index} onClick={()=>reorder(index,-1)}>{t.up}</button><button className="btn-ghost" disabled={index===rules.length-1} onClick={()=>reorder(index,1)}>{t.down}</button><button className="btn-ghost" onClick={()=>setConfirm({text:t.removeConfirm,run:()=>setRules(old=>old.filter(row=>row.id!==rule.id))})}>{t.remove}</button></div></div>)}
     <details><summary>{t.preview} · {rules.length}</summary><ol className={styles.stack}>{rules.map(rule=><li key={rule.id} className={styles.name}>{rule.name||t.kinds[rule.kind]} · {rule.value??""} {rule.unit?t.units[rule.unit]:""} · {t.reactions[rule.reaction]} · {rule.enabled?t.enabled:t.reasons.disabled}</li>)}</ol></details>
     <div className={styles.actions}><Button disabled={!name.trim()||risk.busy||!!system?.archivedAt} onClick={()=>void save()}>{t.save}</Button>{system&&<><Button variant="secondary" onClick={()=>{setId(null);setDraftRevision(bundle!.revision);setName(system.name);}}>{t.duplicate}</Button><Button variant="secondary" disabled={!!system.archivedAt} onClick={()=>setConfirm({text:t.archiveConfirm,run:()=>void run(()=>risk.change(current=>({...current,systems:current.systems.map(item=>item.id===system.id?{...item,archivedAt:new Date().toISOString()}:item)})))})}>{t.archive}</Button></>}</div>
     {message&&<p role="status" className={styles.warning}>{message}</p>}
     {system&&<details><summary>{t.versions} · {system.versions.length}</summary>{system.versions.map(version=><button key={version.id} className="btn-ghost block p-2" onClick={()=>select(system,version.number)}>{version.number} · {version.name} · <time>{version.createdAt}</time></button>)}</details>}
    </div>
    <div className={`${styles.panel} ${styles.stack}`}><h4>{t.assign}</h4><p className={styles.muted}>{t.assignmentHelp}</p><label className={styles.field}>{t.pinned}<select value={versionId} onChange={event=>setVersionId(event.target.value)}><option value="">{t.select}</option>{bundle!.systems.filter(system=>!system.archivedAt).flatMap(system=>system.versions.map(version=><option key={version.id} value={version.id}>{system.name} · {version.number}</option>))}</select></label><fieldset><legend className={styles.muted}>{t.account}</legend>{accounts.filter(account=>!account.archivedAt).map(account=><label key={account.id} className={styles.bar}><input type="checkbox" checked={targets.includes(account.id)} onChange={event=>setTargets(old=>event.target.checked?[...old,account.id]:old.filter(id=>id!==account.id))}/>{account.name} · {account.currency}</label>)}</fieldset><label className={styles.field}>{t.effective}<input type="datetime-local" min={localMinute()} value={effective} onChange={event=>setEffective(event.target.value)}/></label><div className={styles.actions}><Button disabled={!versionId||!targets.length||risk.busy} onClick={()=>void assign(versionId)}>{t.assign}</Button><Button variant="secondary" disabled={!targets.length||risk.busy} onClick={()=>void assign(null)}>{t.unassign}</Button></div><ul className={styles.muted}>{bundle!.assignments.filter(row=>targets.includes(row.accountId)).map(row=><li key={row.id}>{accounts.find(account=>account.id===row.accountId)?.name} · <time>{row.effectiveAt}</time> · {row.versionId?bundle!.systems.flatMap(system=>system.versions).find(version=>version.id===row.versionId)?.name:t.noSystem}</li>)}</ul></div>
   </div>
  </div>}
  {wizard&&<RiskRuleWizard initial={wizard==="new"?undefined:wizard} onClose={()=>setWizard(null)} onSave={rule=>{setRules(old=>old.some(row=>row.id===rule.id)?old.map(row=>row.id===rule.id?rule:row):[...old,rule]);setCategory(rule.category);setWizard(null);}}/>}
  <ConfirmDialog isOpen={!!confirm} title={t.title} description={confirm?.text} confirmLabel={t.confirm} cancelLabel={t.cancel} onCancel={()=>setConfirm(null)} onConfirm={()=>{const action=confirm?.run;setConfirm(null);action?.();}}/>
 </section>;
}
