import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { bundleFromRiskObjects, type RiskObject } from "./records";
import { riskStore, type RiskPending, type RiskStore } from "./store";
import type { RiskBundle } from "./types";
import { RiskError } from "./model";

export type RiskCloudCode = "unavailable" | "disabled" | "offline" | "timeout" | "scope" | "dependency" | "invalid";
export class RiskCloudError extends Error { constructor(public readonly code: RiskCloudCode) { super(code); } }
export interface RiskRemote {
  read(space: string, active: () => boolean): Promise<{revision:number;bundle:RiskBundle}>;
  apply(space: string, operation: RiskPending, active: () => boolean): Promise<{status:"applied";operationRevision:number;revision:number}|{status:"conflict";revision:number}>;
}
const validRevision = (raw: unknown): raw is number => typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0;
export class SupabaseRiskRemote implements RiskRemote {
  constructor(private client: () => SupabaseClient | null = createSupabaseBrowserClient, private timeoutMs = 15_000) {}
  private async rpc(space: string, name: string, args: Record<string,unknown>, active: () => boolean): Promise<unknown> {
    if (!active() || !space.startsWith("account:")) throw new RiskCloudError("scope");
    if (typeof navigator !== "undefined" && navigator.onLine === false) throw new RiskCloudError("offline");
    const client=this.client(); if(!client) throw new RiskCloudError("disabled");
    const controller=new AbortController();
    let timedOut=false;
    let rejectDeadline: (error: RiskCloudError) => void = () => {};
    const deadline=new Promise<never>((_,reject)=>{rejectDeadline=reject;});
    const timer=setTimeout(()=>{timedOut=true;controller.abort();rejectDeadline(new RiskCloudError("timeout"));},this.timeoutMs);
    try {
      return await Promise.race([(async () => {
      const {data:auth,error:authError}=await client.auth.getSession();
      const session=auth.session;
      if(authError || !session || session.user.id!==space.slice(8) || !active()) throw new RiskCloudError("scope");
      if(timedOut) throw new RiskCloudError("timeout");
      // Pin the captured user's token. A later SDK session change must never send A's payload under B's token.
      const {data,error}=await client.rpc(name,args).setHeader("Authorization",`Bearer ${session.access_token}`).abortSignal(controller.signal);
      if(!active()) throw new RiskCloudError("scope");
      if(error) {
        if(timedOut) throw new RiskCloudError("timeout");
        if(error.code==="PGRST202" || error.code==="42883") throw new RiskCloudError("unavailable");
        if(error.code==="42501") throw new RiskCloudError("disabled");
        if(error.code==="23503") throw new RiskCloudError("dependency");
        if(!error.code || error.code==="20") throw new RiskCloudError("offline");
        throw new RiskCloudError("invalid");
      }
      return data;
      })(),deadline]);
    } catch(error) {
      if(error instanceof RiskCloudError) throw error;
      throw new RiskCloudError(timedOut ? "timeout" : "offline");
    } finally {clearTimeout(timer);}
  }
  async read(space: string, active: () => boolean) {
    const raw=await this.rpc(space,"journal_risk_read",{},active);
    if(!raw || typeof raw!=="object" || !("revision" in raw) || !validRevision(raw.revision) || !("objects" in raw) || !Array.isArray(raw.objects)) throw new RiskCloudError("invalid");
    return {revision:raw.revision,bundle:bundleFromRiskObjects(raw.objects as RiskObject[])};
  }
  async apply(space: string, operation: RiskPending, active: () => boolean) {
    const raw=await this.rpc(space,"journal_risk_cas",{p_expected_revision:operation.expectedRemoteRevision,p_operation_id:operation.id,p_changes:operation.changes},active);
    if(!raw || typeof raw!=="object" || !("revision" in raw) || !validRevision(raw.revision) || !("status" in raw)) throw new RiskCloudError("invalid");
    if(raw.status==="conflict") return {status:"conflict" as const,revision:raw.revision};
    if(raw.status!=="applied" || !("operationRevision" in raw) || !validRevision(raw.operationRevision) || raw.operationRevision!==operation.expectedRemoteRevision+1) throw new RiskCloudError("invalid");
    return {status:"applied" as const,revision:raw.revision,operationRevision:raw.operationRevision};
  }
}
/** One bounded pass over the durable queue; no clock arbitration or unbounded retry loop. */
export class RiskSync {
  private running=new Map<string,Promise<void>>();
  constructor(private store:RiskStore=riskStore,private remote:RiskRemote=new SupabaseRiskRemote()) {}
  run(space:string,active:()=>boolean):Promise<void> {
    const running=this.running.get(space); if(running) return running;
    const task=this.flush(space,active).finally(()=>{if(this.running.get(space)===task)this.running.delete(space);});
    this.running.set(space,task); return task;
  }
  private async flush(space:string,active:()=>boolean) {
    if(!active()) throw new RiskError("scope");
    let row=await this.store.read(space,active);
    if(row.conflict) throw new RiskError("conflict");
    // Send pending operations before pulling: a lost successful response can be acknowledged idempotently.
    const count=row.pending.length;
    for(let i=0;i<count;i++) {
      row=await this.store.read(space,active); const operation=row.pending[0]; if(!operation) break;
      const result=await this.remote.apply(space,operation,active);
      if(!active()) throw new RiskError("scope");
      if(result.status==="conflict") { const fresh=await this.remote.read(space,active); await this.store.receive(space,fresh.revision,fresh.bundle,active); throw new RiskError("conflict"); }
      try { await this.store.acknowledge(space,operation.id,result.operationRevision,active); }
      catch(error) {
        const latest=await this.store.read(space,active);
        if(latest.pending.some(row=>row.id===operation.id) || latest.remoteRevision<result.operationRevision) throw error;
        // Another tab acknowledged this exact operation; do not remove a later queued change.
      }
    }
    const fresh=await this.remote.read(space,active);
    const received=await this.store.receive(space,fresh.revision,fresh.bundle,active);
    if(received.conflict) throw new RiskError("conflict");
  }
}
export const riskSync=new RiskSync();
