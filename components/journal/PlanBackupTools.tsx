'use client';
import React,{useEffect,useRef,useState} from 'react';
import {useJournal} from '@/lib/journal/context';
import {useApp} from '@/lib/context';
import {AppStorage} from '@/lib/storage';
import {planBackup,parsePlanBackup,previewPlanRestore,additionsForRestore,type PlanBackup} from '@/lib/journal/plan-backup';
import {formatPlanDate} from '@/lib/journal/plan-date-format';
import {withPlanLock} from '@/lib/journal/plan-persistence';
import {Button} from '@/components/ui';
import {Download,Upload} from 'lucide-react';
import styles from './PlanPresentation.module.css';
export function PlanBackupTools() {
 const {dict,lang}=useApp(),t=dict.journal.planBackup,{getAllRecords,restorePlanRecords,cloudStatus,cloudFlagKnown}=useJournal();
 const [incoming,setIncoming]=useState<{backup:PlanBackup;scope:string;preview:ReturnType<typeof previewPlanRestore>}|null>(null),[state,setState]=useState<'idle'|'failed'|'saved'|'saving'>('idle');
 const alive=useRef(true),op=useRef({counter:0});useEffect(()=>{alive.current=true;const operations=op.current;return()=>{alive.current=false;operations.counter++}},[]);
 const preview=incoming?.preview;
 const fileInput=useRef<HTMLInputElement>(null),[fileName,setFileName]=useState('');
 return <details className={styles.panel}><summary className={styles.title}>{t.title}</summary>
  <p className={styles.help}>{dict.journal.planPresentation.backupHint}</p>
  <div className={styles.toolbar}>
   <Button size="sm" onClick={()=>{const data=planBackup(getAllRecords()),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='ayra-plans-backup.json';a.click();URL.revokeObjectURL(url)}}><Download size={15} aria-hidden="true"/>{t.export}</Button>
   <div className={styles.picker}>
    <Button variant="secondary" size="sm" disabled={state==='saving'} onClick={()=>fileInput.current?.click()}><Upload size={15} aria-hidden="true"/>{t.import}</Button>
    <span className={styles.filename} aria-live="polite" title={fileName}>{fileName||t.noFile}</span>
    <input ref={fileInput} aria-label={t.import} hidden type="file" accept="application/json,.json" disabled={state==='saving'} onChange={async event=>{
    const file=event.target.files?.[0],scope=AppStorage.getActiveSpaceId(),token=++op.current.counter;setIncoming(null);setState('idle');setFileName(file?.name??'');if(!file)return;
    try{if(file.size>16*1024*1024)throw Error('Backup too large');const backup=parsePlanBackup(JSON.parse(await file.text()));if(!alive.current||token!==op.current.counter||scope!==AppStorage.getActiveSpaceId())return;setIncoming({backup,scope,preview:previewPlanRestore(getAllRecords(),backup)})}
    catch{if(alive.current&&token===op.current.counter&&scope===AppStorage.getActiveSpaceId())setState('failed')}
   }}/></div>
  </div>
  {preview&&<div className={styles.preview}><p>{t.preview}</p><ul className="max-h-48 overflow-auto">{preview.map(row=><li key={row.kind+row.key}>{formatPlanDate(row.key,lang)} · {row.kind==='day'?dict.journal.tradingPlan.dayTab:dict.journal.tradingPlan.weekTab} · {t[row.status]}</li>)}</ul>
   <p className="text-mu">{t.confirm}</p><Button size="sm" disabled={state==='saving'||!cloudFlagKnown||!preview.some(row=>row.status==='new')||!!cloudStatus.conflicts} onClick={async()=>{
    if(!incoming)return;const token=++op.current.counter;setState('saving');try{await withPlanLock(incoming.scope,()=>{
     if(!alive.current||token!==op.current.counter)throw Error('Owner changed');const current=getAllRecords();if(JSON.stringify(previewPlanRestore(current,incoming.backup))!==JSON.stringify(incoming.preview))throw Error('Preview changed');
     restorePlanRecords(additionsForRestore(current,incoming.backup));
    });if(alive.current&&token===op.current.counter&&incoming.scope===AppStorage.getActiveSpaceId()){setState('saved');setIncoming(null)}}catch{if(alive.current&&token===op.current.counter)setState('failed')}
   }}>{t.restore}</Button>
  </div>}
  {state!=='idle'&&<p role={state==='failed'?'alert':'status'} className={styles.status}>{t[state]}</p>}
 </details>;
}

