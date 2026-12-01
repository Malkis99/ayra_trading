'use client';
import React,{useEffect,useRef,useState} from 'react';
import {useJournal} from '@/lib/journal/context';
import {useApp} from '@/lib/context';
import {AppStorage} from '@/lib/storage';
import {planBackup,parsePlanBackup,previewPlanRestore,additionsForRestore,type PlanBackup} from '@/lib/journal/plan-backup';
import {withPlanLock} from '@/lib/journal/plan-persistence';
import {Button} from '@/components/ui';
export function PlanBackupTools() {
 const {dict}=useApp(),t=dict.journal.planBackup,{getAllRecords,restorePlanRecords,cloudStatus,cloudFlagKnown}=useJournal();
 const [incoming,setIncoming]=useState<{backup:PlanBackup;scope:string;preview:ReturnType<typeof previewPlanRestore>}|null>(null),[state,setState]=useState<'idle'|'failed'|'saved'|'saving'>('idle');
 const alive=useRef(true),op=useRef({counter:0});useEffect(()=>{alive.current=true;const operations=op.current;return()=>{alive.current=false;operations.counter++}},[]);
 const preview=incoming?.preview;
 return <details className="rounded-xl border border-line bg-s1 p-3 min-w-0"><summary className="cursor-pointer text-xs font-semibold text-vi">{t.title}</summary>
  <p className="text-xs text-mu my-2">{t.help}</p>
  <div className="flex flex-wrap items-center gap-2">
   <Button size="sm" onClick={()=>{const data=planBackup(getAllRecords()),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='ayra-plans-backup.json';a.click();URL.revokeObjectURL(url)}}>{t.export}</Button>
   <label className="text-xs text-mu">{t.import}<input type="file" accept="application/json,.json" className="block max-w-full text-xs" disabled={state==='saving'} onChange={async event=>{
    const file=event.target.files?.[0],scope=AppStorage.getActiveSpaceId(),token=++op.current.counter;setIncoming(null);setState('idle');if(!file)return;
    try{if(file.size>16*1024*1024)throw Error('Backup too large');const backup=parsePlanBackup(JSON.parse(await file.text()));if(!alive.current||token!==op.current.counter||scope!==AppStorage.getActiveSpaceId())return;setIncoming({backup,scope,preview:previewPlanRestore(getAllRecords(),backup)})}
    catch{if(alive.current&&token===op.current.counter&&scope===AppStorage.getActiveSpaceId())setState('failed')}
   }}/></label>
  </div>
  {preview&&<div className="space-y-2 mt-3 text-xs"><p>{t.preview}</p><ul className="max-h-48 overflow-auto">{preview.map(row=><li key={row.kind+row.key}>{row.key} · {row.kind==='day'?dict.journal.tradingPlan.dayTab:dict.journal.tradingPlan.weekTab} · {t[row.status]}</li>)}</ul>
   <p className="text-mu">{t.confirm}</p><Button size="sm" disabled={state==='saving'||!cloudFlagKnown||!preview.some(row=>row.status==='new')||!!cloudStatus.conflicts} onClick={async()=>{
    if(!incoming)return;const token=++op.current.counter;setState('saving');try{await withPlanLock(incoming.scope,()=>{
     if(!alive.current||token!==op.current.counter)throw Error('Owner changed');const current=getAllRecords();if(JSON.stringify(previewPlanRestore(current,incoming.backup))!==JSON.stringify(incoming.preview))throw Error('Preview changed');
     restorePlanRecords(additionsForRestore(current,incoming.backup));
    });if(alive.current&&token===op.current.counter&&incoming.scope===AppStorage.getActiveSpaceId()){setState('saved');setIncoming(null)}}catch{if(alive.current&&token===op.current.counter)setState('failed')}
   }}>{t.restore}</Button>
  </div>}
  {state!=='idle'&&<p role={state==='failed'?'alert':'status'} className="mt-2 text-xs text-mu">{t[state]}</p>}
 </details>;
}

