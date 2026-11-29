import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RiskStore, type RiskPending } from "./store";
import { RiskCloudError, RiskSync, SupabaseRiskRemote, type RiskRemote } from "./cloud";
import { bundleFromRiskObjects, riskObjectKey, type RiskObject } from "./records";
import { emptyRiskBundle, type RiskBundle } from "./types";
import { assignRisk,saveRiskSystem } from "./model";
import { saveRiskDay,dayForEntry } from "./daily";
const A="account:11111111-1111-4111-8111-111111111111";
function create(bundle:RiskBundle,name="System") { return saveRiskSystem(bundle,null,name,"",[],false,"2026-11-29T12:00:00Z",()=>crypto.randomUUID()); }
class FakeRemote implements RiskRemote {
  revision=0; objects=new Map<string,RiskObject>(); operations=new Map<string,number>(); calls=0; lose=false;
  async read() { return {revision:this.revision,bundle:bundleFromRiskObjects([...this.objects.values()])}; }
  async apply(_space:string,operation:RiskPending) {
    this.calls++; const old=this.operations.get(operation.id);
    if(old) return {status:"applied" as const,operationRevision:old,revision:this.revision};
    if(operation.expectedRemoteRevision!==this.revision) return {status:"conflict" as const,revision:this.revision};
    for(const row of operation.changes) this.objects.set(riskObjectKey(row),structuredClone(row));
    this.revision++; this.operations.set(operation.id,this.revision);
    if(this.lose) { this.lose=false; throw new RiskCloudError("offline"); }
    return {status:"applied" as const,operationRevision:this.revision,revision:this.revision};
  }
}
const store=()=>new RiskStore(`risk-cloud-test-${crypto.randomUUID()}`);
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});

describe("bounded risk cloud synchronization",()=>{
  it("syncs immutable account-scoped daily limits between devices and replays a lost response once",async()=>{
    const a=store(),b=store(),remote=new FakeRemote(),now="2026-11-30T08:00:00Z";
    let bundle=create(emptyRiskBundle());const versionId=bundle.systems[0].versions[0].id;
    for(const accountId of ["trade-a","trade-b"])bundle=assignRisk(bundle,accountId,versionId,now,now,()=>crypto.randomUUID());
    await a.change(A,0,()=>bundle);await new RiskSync(a,remote).run(A,()=>true);await new RiskSync(b,remote).run(A,()=>true);
    const write=(document:RiskBundle,accountId:string)=>saveRiskDay(document,{accountId,date:"2026-11-30",timezone:"UTC",currency:"USD",assignmentId:document.assignments.find(row=>row.accountId===accountId)!.id,versionId,overrides:{}},now,()=>crypto.randomUUID());
    const local=await a.read(A);await a.change(A,local.bundle.revision,document=>write(document,"trade-a"));remote.lose=true;
    await expect(new RiskSync(a,remote).run(A,()=>true)).rejects.toMatchObject({code:"offline"});await new RiskSync(a,remote).run(A,()=>true);
    await new RiskSync(b,remote).run(A,()=>true);let other=await b.read(A);expect(other.bundle.days).toHaveLength(1);
    await b.change(A,other.bundle.revision,document=>write(document,"trade-b"));await new RiskSync(b,remote).run(A,()=>true);await new RiskSync(a,remote).run(A,()=>true);
    other=await a.read(A);expect(other.bundle.days).toHaveLength(2);expect(dayForEntry(other.bundle,"trade-a","2026-11-30T10:00:00Z")?.accountId).toBe("trade-a");expect(dayForEntry(other.bundle,"trade-b","2026-11-30T10:00:00Z")?.accountId).toBe("trade-b");expect(remote.revision).toBe(3);
  });
  it("lost response retries the identical operation ID and never duplicates a version",async()=>{
    const db=store(),remote=new FakeRemote(),sync=new RiskSync(db,remote);
    const created=await db.change(A,0,bundle=>create(bundle)); remote.lose=true;
    await expect(sync.run(A,()=>true)).rejects.toMatchObject({code:"offline"});
    expect((await db.read(A)).pending[0].id).toBe(created.pending[0].id);
    await sync.run(A,()=>true);
    expect(remote.revision).toBe(1);expect(remote.calls).toBe(2);expect(remote.objects.size).toBe(2);
    expect((await db.read(A)).pending).toEqual([]);
  });
  it("fast sequential edits have a durable ordered queue and concurrent sync calls share one pass",async()=>{
    const db=store(),remote=new FakeRemote(),sync=new RiskSync(db,remote);
    await db.change(A,0,bundle=>create(bundle,"One"));await db.change(A,1,bundle=>create(bundle,"Two"));
    const first=sync.run(A,()=>true),second=sync.run(A,()=>true);expect(first).toBe(second);await first;
    expect(remote.revision).toBe(2);expect((await db.read(A)).pending).toEqual([]);
    const other=store();await new RiskSync(other,remote).run(A,()=>true);
    expect((await other.read(A)).bundle.systems.map(system=>system.name).sort()).toEqual(["One","Two"]);
  });
  it("two devices never silently overwrite each other: conflict keeps local drafts and the newer remote",async()=>{
    const a=store(),b=store(),remote=new FakeRemote();
    await a.change(A,0,bundle=>create(bundle,"A"));await b.change(A,0,bundle=>create(bundle,"B"));
    await new RiskSync(a,remote).run(A,()=>true);
    await expect(new RiskSync(b,remote).run(A,()=>true)).rejects.toMatchObject({code:"conflict"});
    const local=await b.read(A);expect(local.bundle.systems[0].name).toBe("B");expect(local.conflict?.document.systems[0].name).toBe("A");
    expect(remote.revision).toBe(1);expect(local.pending).toHaveLength(1);
  });
  it("an A response arriving after a scope transition is never acknowledged in the new space",async()=>{
    const db=store(),remote=new FakeRemote(),sync=new RiskSync(db,remote);let active=true;
    await db.change(A,0,bundle=>create(bundle));
    const original=remote.apply.bind(remote);vi.spyOn(remote,"apply").mockImplementation(async(...args)=>{const result=await original(...args);active=false;return result;});
    await expect(sync.run(A,()=>active)).rejects.toMatchObject({code:"scope"});
    expect((await db.read(A)).pending).toHaveLength(1);expect((await db.read("guest")).bundle).toEqual(emptyRiskBundle());
    active=true;vi.restoreAllMocks();await sync.run(A,()=>active);expect(remote.revision).toBe(1);
  });
});

describe("Supabase RPC contract and account binding",()=>{
  const session={user:{id:A.slice(8)},access_token:"fake-risk-test-token"};
  it("pins the session token before RPC and validates the server response",async()=>{
    const setHeader=vi.fn(),abortSignal=vi.fn();
    const query={setHeader,abortSignal};setHeader.mockReturnValue(query);abortSignal.mockResolvedValue({data:{revision:0,objects:[]},error:null});
    const rpc=vi.fn(()=>query),client={auth:{getSession:vi.fn(async()=>({data:{session},error:null}))},rpc} as unknown as SupabaseClient;
    expect(await new SupabaseRiskRemote(()=>client).read(A,()=>true)).toEqual({revision:0,bundle:emptyRiskBundle()});
    expect(setHeader).toHaveBeenCalledWith("Authorization",`Bearer ${session.access_token}`);
    expect(rpc).toHaveBeenCalledWith("journal_risk_read",{});
  });
  it("missing migration is unavailable, never a successful empty read",async()=>{
    const query={setHeader:vi.fn(),abortSignal:vi.fn()};query.setHeader.mockReturnValue(query);query.abortSignal.mockResolvedValue({data:null,error:{code:"PGRST202"}});
    const client={auth:{getSession:async()=>({data:{session},error:null})},rpc:()=>query} as unknown as SupabaseClient;
    await expect(new SupabaseRiskRemote(()=>client).read(A,()=>true)).rejects.toMatchObject({code:"unavailable"});
  });
  it("an unresolved auth read is bounded; a timed-out operation never sends a late RPC",async()=>{
    vi.useFakeTimers();let release:(value:unknown)=>void=()=>{};const rpc=vi.fn();
    const client={auth:{getSession:()=>new Promise(resolve=>{release=resolve;})},rpc} as unknown as SupabaseClient;
    const result=new SupabaseRiskRemote(()=>client,10).read(A,()=>true);const rejected=expect(result).rejects.toMatchObject({code:"timeout"});
    await vi.advanceTimersByTimeAsync(10);await rejected;release({data:{session},error:null});await Promise.resolve();await Promise.resolve();expect(rpc).not.toHaveBeenCalled();
  });
  it("wrong-account/Guest calls never reach an RPC",async()=>{
    const rpc=vi.fn(),client={auth:{getSession:async()=>({data:{session},error:null})},rpc} as unknown as SupabaseClient;
    const remote=new SupabaseRiskRemote(()=>client);
    await expect(remote.read("account:22222222-2222-4222-8222-222222222222",()=>true)).rejects.toMatchObject({code:"scope"});
    await expect(remote.read("guest",()=>true)).rejects.toMatchObject({code:"scope"});expect(rpc).not.toHaveBeenCalled();
  });
});
