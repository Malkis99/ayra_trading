"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { useJournal } from "../context";
import { RiskError } from "./model";
import { RiskCloudError, riskSync } from "./cloud";
import { riskScopeTicket, riskStore, subscribeRisk, type RiskLocalRow } from "./store";
import type { RiskBundle } from "./types";
const subscribeSpace = (notify:()=>void) => spaceTabChannel.subscribe(notify);
export function useRisk(openCloud=false) {
 const space=useSyncExternalStore(subscribeSpace,()=>AppStorage.getActiveSpaceId(),()=>"guest");
 const {cloudActive,syncMode,online}=useJournal();
 const [data,setData]=useState<{space:string;row:RiskLocalRow}|null>(null);
 const [error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[cloud,setCloud]=useState<string>("local");
 const mounted=useRef(false), attempted=useRef("");
 const row=data?.space===space ? data.row : null;
 const reload=useCallback(async()=>{
  const ticket=riskScopeTicket();
  try { const next=await riskStore.read(ticket.space,ticket.active); if(mounted.current&&ticket.active()){setData({space:ticket.space,row:next});setError(null);} }
  catch(error){if(mounted.current&&ticket.active())setError(error instanceof RiskError ? error.code : "storage");}
 },[]);
 useEffect(()=>{mounted.current=true;setData(null);setError(null);setBusy(false);setCloud("local");attempted.current="";void reload();const off=subscribeRisk(space,()=>void reload());return()=>{mounted.current=false;off();};},[space,reload]);
 const change=useCallback(async(apply:(bundle:RiskBundle)=>RiskBundle)=>{
  if(!row)throw new RiskError("storage");
  const ticket=riskScopeTicket();if(ticket.space!==space)throw new RiskError("scope");
  setBusy(true);setError(null);
  try {const next=await riskStore.change(space,row.bundle.revision,apply,ticket.active);if(mounted.current&&ticket.active())setData({space,row:next});return next;}
  catch(error){if(mounted.current&&ticket.active())setError(error instanceof RiskError?error.code:"storage");throw error;}
  finally{if(mounted.current&&ticket.active())setBusy(false);}
 },[space,row]);
 const sync=useCallback(async()=>{
  if(!cloudActive||space==="guest")return;
  const ticket=riskScopeTicket();setCloud("syncing");
  try{await riskSync.run(space,ticket.active);if(mounted.current&&ticket.active())setCloud("synced");}
  catch(error){if(mounted.current&&ticket.active())setCloud(error instanceof RiskCloudError||error instanceof RiskError?error.code:"error");}
  await reload();
 },[space,cloudActive,reload]);
 const pendingKey=row?.pending.map(operation=>operation.id).join(",")??"";
 const configured=!!row?.bundle.systems.length;
 useEffect(()=>{
  const now=Date.now(),next=row?.bundle.assignments.map(row=>Date.parse(row.effectiveAt)).filter(at=>at>now).sort((a,b)=>a-b)[0];
  if(next===undefined)return;
  const timer=setTimeout(()=>void reload(),Math.min(next-now+1,2_147_483_647));return()=>clearTimeout(timer);
 },[row?.bundle.assignments,reload]);
 useEffect(()=>{
  if(!cloudActive||!online||syncMode!=="auto"||(!openCloud&&!configured)||!row||row.conflict)return;
  const key=`${space}:${pendingKey}:${online}:${openCloud}`;
  if(attempted.current===key)return;attempted.current=key;
  void sync();
 },[space,pendingKey,cloudActive,online,syncMode,openCloud,configured,row,sync]);
 const acceptCloud=async()=>{if(!row)return;const ticket=riskScopeTicket();try{await riskStore.acceptCloud(space,row.bundle.revision,ticket.active);await reload();setCloud("synced");}catch{setError("conflict");}};
 return {space,row,error,busy,cloud,cloudActive,syncMode,change,sync,reload,acceptCloud};
}
