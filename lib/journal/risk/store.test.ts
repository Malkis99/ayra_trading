import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RiskStore,riskScopeTicket } from "./store";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { RiskError, saveRiskSystem } from "./model";
import { emptyRiskBundle, type RiskBundle } from "./types";
import { bundleFromRiskObjects, riskChanges, riskObjects } from "./records";
const A = "account:11111111-1111-4111-8111-111111111111", B = "account:22222222-2222-4222-8222-222222222222";
const now = "2026-11-29T12:00:00Z";
const store = () => new RiskStore(`risk-test-${crypto.randomUUID()}`);
function created(bundle: RiskBundle, name="System") { return saveRiskSystem(bundle,null,name,"",[],false,now,()=>crypto.randomUUID()); }
afterEach(() => { vi.restoreAllMocks(); });

describe("risk IndexedDB transactions", () => {
  it("real scope tickets fence A → B → Guest → A, including a late operation after returning to A",async()=>{
    const db=store();AppStorage.setUserId(A.slice(8));const ticket=riskScopeTicket();
    AppStorage.setUserId(B.slice(8));spaceTabChannel.notifyLocal(A,B);
    AppStorage.setUserId(null);spaceTabChannel.notifyLocal(B,"guest");
    AppStorage.setUserId(A.slice(8));spaceTabChannel.notifyLocal("guest",A);
    expect(ticket.active()).toBe(false);await expect(db.change(A,0,bundle=>created(bundle),ticket.active)).rejects.toThrow("scope");
    const fresh=riskScopeTicket();await db.change(A,0,bundle=>created(bundle),fresh.active);expect((await db.read(B)).bundle.systems).toEqual([]);expect((await db.read("guest")).bundle.systems).toEqual([]);AppStorage.setUserId(null);spaceTabChannel.notifyLocal(A,"guest");
  });
  it("confirms persistence only after completion and survives a fresh instance", async () => {
    const name=`risk-test-${crypto.randomUUID()}`, first=new RiskStore(name);
    const saved=await first.change(A,0,bundle=>created(bundle));
    expect(saved.bundle.revision).toBe(1);
    expect(saved.pending).toHaveLength(1);
    expect(saved.pending[0].expectedRemoteRevision).toBe(0);
    const read=await new RiskStore(name).read(A);
    expect(read).toEqual(saved);
    expect(read.pending[0].changes.map(row=>row.kind)).toEqual(["system","version"]);
  });
  it("atomically accepts exactly one of two stale-revision edits in different tabs", async () => {
    const name=`risk-test-${crypto.randomUUID()}`, a=new RiskStore(name), b=new RiskStore(name);
    const results=await Promise.allSettled([a.change(A,0,bundle=>created(bundle,"Left")),b.change(A,0,bundle=>created(bundle,"Right"))]);
    expect(results.filter(row=>row.status==="fulfilled")).toHaveLength(1);
    const failed=results.find(row=>row.status==="rejected") as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(RiskError); expect(failed.reason.code).toBe("conflict");
    const saved=await a.read(A); expect(saved.bundle.systems).toHaveLength(1); expect(saved.bundle.revision).toBe(1);
  });
  it("keeps A, B and Guest isolated, and Guest never creates a cloud outbox", async () => {
    const db=store(); await db.change(A,0,bundle=>created(bundle,"A")); await db.change("guest",0,bundle=>created(bundle,"Guest"));
    expect((await db.read(B)).bundle.systems).toEqual([]);
    expect((await db.read(A)).bundle.systems[0].name).toBe("A");
    expect((await db.read("guest")).bundle.systems[0].name).toBe("Guest");
    expect((await db.read("guest")).pending).toEqual([]);
  });
  it("does not write when a scope ticket is stale, even if the visible space is A again", async () => {
    const db=store(); let generation=1; const old=()=>generation===1; generation=3;
    await expect(db.change(A,0,bundle=>created(bundle),old)).rejects.toMatchObject({code:"scope"});
    expect((await db.read(A)).bundle.revision).toBe(0);
  });
  it("retains ordered operation IDs after a lost response and acknowledges exactly the head", async () => {
    const db=store(); const first=await db.change(A,0,bundle=>created(bundle),()=>true,"operation-one");
    const second=await db.change(A,1,bundle=>created(bundle,"Two"),()=>true,"operation-two");
    expect(second.pending.map(row=>[row.id,row.expectedRemoteRevision])).toEqual([["operation-one",0],["operation-two",1]]);
    await expect(db.acknowledge(A,"operation-two",2)).rejects.toMatchObject({code:"conflict"});
    expect((await db.read(A)).pending[0].id).toBe(first.pending[0].id);
    const ack=await db.acknowledge(A,"operation-one",1);
    expect(ack.bundle.systems).toHaveLength(2); expect(ack.pending.map(row=>row.id)).toEqual(["operation-two"]);
    await db.acknowledge(A,"operation-two",2); expect((await db.read(A)).pending).toEqual([]);
  });
  it("never overwrites offline edits on pull; explicit cloud resolution preserves a backup", async () => {
    const db=store(); const local=await db.change(A,0,bundle=>created(bundle,"Local"));
    const remote=created(emptyRiskBundle(),"Cloud");
    const conflict=await db.receive(A,1,remote);
    expect(conflict.bundle.systems[0].name).toBe("Local"); expect(conflict.conflict?.document.systems[0].name).toBe("Cloud");
    await expect(db.acceptCloud(A,0)).rejects.toMatchObject({code:"conflict"});
    const resolved=await db.acceptCloud(A,local.bundle.revision);
    expect(resolved.bundle.systems[0].name).toBe("Cloud"); expect(resolved.backups[0].systems[0].name).toBe("Local");
    expect(resolved.pending).toEqual([]); expect(resolved.remoteRevision).toBe(1);
  });
  it("does not acknowledge a failed IndexedDB opening or an invalid draft", async () => {
    const db=store();
    await expect(db.change(A,0,bundle=>({...bundle,schemaVersion:2} as unknown as RiskBundle))).rejects.toMatchObject({code:"newer"});
    expect((await db.read(A)).bundle.revision).toBe(0);
    vi.spyOn(indexedDB,"open").mockImplementation(()=>{throw new Error("Denied");});
    await expect(db.change(A,0,bundle=>created(bundle))).rejects.toMatchObject({code:"storage"});
  });
});

describe("risk cloud object projection", () => {
  it("round-trips unknown fields and every immutable version, without rewriting history", () => {
    const first=created({...emptyRiskBundle(),future:{keep:true}});
    const second=saveRiskSystem(first,first.systems[0].id,"New name","",[],true,now,()=>crypto.randomUUID());
    expect(bundleFromRiskObjects(riskObjects(second))).toEqual(second);
    const changes=riskChanges(first,second);
    expect(changes.map(row=>row.kind)).toEqual(["system","version"]);
    expect(changes.some(row=>row.id===first.systems[0].versions[0].id)).toBe(false);
    expect(()=>riskChanges(second,first)).toThrow("historical");
  });
  it("compares JSON keys canonically and refuses unknown object kinds", () => {
    const first=created(emptyRiskBundle()); const reversed=JSON.parse(JSON.stringify(first));
    reversed.systems[0]={versions:reversed.systems[0].versions,id:first.systems[0].id,name:"System",description:"",archivedAt:null,template:false};
    expect(riskChanges(first,reversed)).toEqual([]);
    expect(()=>bundleFromRiskObjects([{kind:"future",id:"id",data:{id:"id"}} as never])).toThrow("newer");
  });
});
