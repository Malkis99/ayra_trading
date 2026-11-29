import "fake-indexeddb/auto";
import { describe,it,expect } from "vitest";
import { emptyRiskBundle,type RiskRule } from "./types";
import { assignedRisk,assignRisk,parseRiskBundle,saveRiskSystem } from "./model";
import { dayForEntry,planRiskSelection,saveRiskDay } from "./daily";
import { evaluateRisk } from "./engine";
import { buildRiskReceipt,appendRiskReceipt } from "./receipts";
import { riskObjects,bundleFromRiskObjects,riskChanges } from "./records";
import { mergeRiskImport } from "./transfer";
import { RiskStore } from "./store";
import type { Account,Trade } from "../types";
const now="2026-11-30T08:00:00Z",entry="2026-11-30T10:00:00Z",date="2026-11-30",uuid=()=>crypto.randomUUID();
const rule=(id:string,kind:RiskRule["kind"],value:number,unit:RiskRule["unit"]):RiskRule=>({id,kind,category:kind==="tradeRisk"||kind==="dailyRisk"?"capital":"limits",name:"",description:"",enabled:true,mode:"automatic",reaction:"review",value,unit});
const rules=[rule("risk","tradeRisk",1,"percent"),rule("day","dailyRisk",200,"money"),rule("count","dailyTrades",3,"count"),rule("rr","minRR",2,"ratio")];
function initial(){let bundle=saveRiskSystem(emptyRiskBundle(),null,"A rules","",rules,false,now,uuid);bundle=saveRiskSystem(bundle,null,"B rules","",[{...rules[0],value:2}],false,now,uuid);for(const [index,id]of ["a","b"].entries())bundle=assignRisk(bundle,id,bundle.systems[index].versions[0].id,now,now,uuid);return bundle;}
const account:Account={id:"a",name:"A",type:"personal",currency:"USD",platform:"manual",createdAt:now};
const trade:Trade={id:"trade",accountId:"a",instrument:"EURUSD",direction:"long",openedAt:entry,createdAt:entry,updatedAt:entry,status:"open",result:"breakeven",riskPercent:.75,riskAmount:120,entryPrice:100,stopLoss:95,takeProfit:112.5,emotions:[],mistakes:[],schemaVersion:6,verification:"unverified",source:"manual"};
function save(bundle=initial(),id="a",value=.5,day=date,at=now){const chosen=planRiskSelection(bundle,id,day,"UTC",at)!;return saveRiskDay(bundle,{accountId:id,date:day,timezone:"UTC",currency:"USD",assignmentId:chosen.assignment.id,versionId:chosen.version.id,overrides:{risk:{value,unit:"percent"}}},at,uuid);}
describe("account-scoped daily risk",()=>{
 it("keeps A/B separate on one date, resolves references without cloning base rules",()=>{
  const bundle=save(save(initial()),"b",1.5);
  expect(dayForEntry(bundle,"a",entry)?.overrides.risk.value).toBe(.5);expect(dayForEntry(bundle,"b",entry)?.overrides.risk.value).toBe(1.5);
  expect(planRiskSelection(bundle,"a",date,"UTC",entry)?.version.name).toBe("A rules");expect(planRiskSelection(bundle,"b",date,"UTC",entry)?.version.name).toBe("B rules");
  expect(bundle.days![0]).not.toHaveProperty("rules");expect(bundle.systems[0].versions[0].rules[0].value).toBe(1);
 });
 it("uses lower maxima and higher minimum RR in exactly one check per rule; identifies source",()=>{
  const base=initial(),selected=assignedRisk(base,"a",entry)!;
  const bundle=saveRiskDay(base,{accountId:"a",date,timezone:"UTC",currency:"USD",assignmentId:selected.assignment.id,versionId:selected.version.id,overrides:{risk:{value:.5,unit:"percent"},day:{value:100,unit:"money"},count:{value:2,unit:"count"},rr:{value:3,unit:"ratio"}}},now,uuid);
  const checks=evaluateRisk(selected.version,{account,trade,trades:[],timezone:"UTC",daily:dayForEntry(bundle,"a",entry)});
  expect(checks).toHaveLength(4);expect(checks.map(row=>[row.limit,row.state])).toEqual([[.5,"violated"],[100,"violated"],[2,"passed"],[3,"violated"]]);expect(checks.every(row=>row.evidence?.limitSource==="day")).toBe(true);
  const b=assignedRisk(bundle,"b",entry)!;expect(evaluateRisk(b.version,{account:{...account,id:"b"},trade:{...trade,accountId:"b"},trades:[],timezone:"UTC",daily:bundle.days![0]})[0]).toMatchObject({limit:2,state:"passed"});
 });
 it.each([1.5,-1,NaN,Infinity])("rejects weakening/invalid daily maximum %s",value=>expect(()=>save(initial(),"a",value)).toThrow("invalid"));
 it("rejects incompatible units, lower RR, fractional counts and unknown rules",()=>{
  const bundle=save(),day=bundle.days![0];
  for(const overrides of [{risk:{value:.5,unit:"money"}},{rr:{value:1,unit:"ratio"}},{count:{value:1.5,unit:"count"}},{unknown:{value:1,unit:"money"}}])expect(()=>parseRiskBundle({...bundle,days:[{...day,overrides}]})).toThrow("invalid");
 });
 it("ignores legacy shared limits in Builder; no assigned system creates no fabricated receipt",async()=>{
  const base=initial(),selected=assignedRisk(base,"a",entry)!;
  const checks=evaluateRisk(selected.version,{account,trade,trades:[],timezone:"UTC",plan:{date,bias:[],levels:[],events:[],checklist:[],createdAt:now,updatedAt:now,limits:{maxRiskPerTrade:{type:"percent",value:.1},maxTrades:0}}});
  expect(checks[0]).toMatchObject({limit:1,state:"passed"});expect(checks[2]).toMatchObject({limit:3,state:"passed"});expect(await buildRiskReceipt(emptyRiskBundle(),{account,trade,trades:[],timezone:"UTC"},entry,uuid)).toBeNull();
 });
 it("pins past day and receipts; a new assignment does not apply old overrides or rewrite history",async()=>{
  let bundle=save();const first=(await buildRiskReceipt(bundle,{account,trade,trades:[],timezone:"UTC"},entry,uuid))!;bundle=appendRiskReceipt(bundle,first);
  const changed=saveRiskSystem(bundle,bundle.systems[0].id,"New rules","",[{...rules[0],value:.2}],false,"2026-12-01T08:00:00Z",uuid);
  const revised=assignRisk(changed,"a",changed.systems[0].versions[1].id,"2026-12-01T08:00:00Z","2026-12-01T08:00:00Z",uuid);
  expect(planRiskSelection(revised,"a",date,"UTC","2026-12-02T08:00:00Z")?.version.rules[0].value).toBe(1);expect(revised.receipts[0]).toEqual(first);
  expect(dayForEntry(revised,"a","2026-12-01T10:00:00Z")).toBeUndefined();
  await expect(buildRiskReceipt(revised,{account,trade,trades:[{...trade,id:"later"}],timezone:"UTC"},"2026-12-02T08:00:00Z",uuid)).resolves.toMatchObject({id:first.id});
  expect(()=>save(revised,"a",.1,date,"2026-12-02T08:00:00Z")).toThrow("historical");
 });
 it("later daily edits apply only after their effectiveAt, and cannot disable account rules",()=>{
  let bundle=save();bundle=save(bundle,"a",.25,date,"2026-11-30T11:00:00Z");expect(dayForEntry(bundle,"a",entry)?.overrides.risk.value).toBe(.5);expect(dayForEntry(bundle,"a","2026-11-30T12:00:00Z")?.overrides.risk.value).toBe(.25);
  const selected=assignedRisk(bundle,"a",entry)!;bundle=saveRiskDay(bundle,{accountId:"a",date,timezone:"UTC",currency:"USD",assignmentId:selected.assignment.id,versionId:selected.version.id,overrides:{}},"2026-11-30T12:00:00Z",uuid);
  expect(evaluateRisk(selected.version,{account,trade:{...trade,openedAt:"2026-11-30T13:00:00Z"},trades:[],timezone:"UTC",daily:dayForEntry(bundle,"a","2026-11-30T13:00:00Z")})[0].limit).toBe(1);expect(bundle.days).toHaveLength(3);
 });
 it("daily snapshot uses its IANA calendar around UTC midnight and DST",()=>{
  const bundle=initial(),selected=assignedRisk(bundle,"a",entry)!;
  const saved=saveRiskDay(bundle,{accountId:"a",date,timezone:"America/New_York",currency:"USD",assignmentId:selected.assignment.id,versionId:selected.version.id,overrides:{risk:{value:.5,unit:"percent"}}},now,uuid);
  expect(dayForEntry(saved,"a","2026-12-01T04:59:59Z")?.date).toBe(date);expect(dayForEntry(saved,"a","2026-12-01T05:00:00Z")).toBeUndefined();
 });
 it("day records roundtrip through cloud objects/export; cannot mutate or delete history",()=>{
  const bundle=save();expect(bundleFromRiskObjects(riskObjects(bundle))).toEqual(bundle);expect(mergeRiskImport(emptyRiskBundle(),bundle,["a","b"],[])).toEqual({...bundle,revision:0});
  expect(()=>riskChanges(bundle,{...bundle,days:[]})).toThrow("historical");expect(()=>riskChanges(bundle,{...bundle,days:bundle.days!.map(day=>({...day,overrides:{}}))})).toThrow("historical");
 });
 it("does not reinterpret monetary daily caps after an account currency change",()=>{
  const base=initial(),selected=assignedRisk(base,"a",entry)!;
  const saved=saveRiskDay(base,{accountId:"a",date,timezone:"UTC",currency:"USD",assignmentId:selected.assignment.id,versionId:selected.version.id,overrides:{day:{value:100,unit:"money"}}},now,uuid);
  expect(evaluateRisk(selected.version,{account:{...account,currency:"EUR"},trade,trades:[],timezone:"UTC",daily:dayForEntry(saved,"a",entry)})[1]).toMatchObject({state:"insufficient",reason:"incomparableCurrency"});
 });
 it("explicit same-day rebind preserves old references and applies only to later entries",()=>{
  let bundle=save();const before=bundle.days![0];bundle=saveRiskSystem(bundle,bundle.systems[0].id,"New","",[{...rules[0],value:.2}],false,"2026-11-30T11:00:00Z",uuid);bundle=assignRisk(bundle,"a",bundle.systems[0].versions[1].id,"2026-11-30T11:00:00Z","2026-11-30T11:00:00Z",uuid);
  expect(()=>save(bundle,"a",.1,date,"2026-11-30T12:00:00Z")).toThrow("conflict");
  const current=assignedRisk(bundle,"a","2026-11-30T12:00:00Z")!;
  bundle=saveRiskDay(bundle,{accountId:"a",date,timezone:"UTC",currency:"USD",assignmentId:current.assignment.id,versionId:current.version.id,overrides:{risk:{value:.1,unit:"percent"}}},"2026-11-30T12:00:00Z",uuid);
  expect(dayForEntry(bundle,"a",entry)?.id).toBe(before.id);expect(dayForEntry(bundle,"a","2026-11-30T13:00:00Z")?.versionId).toBe(current.version.id);expect(bundle.days![0]).toEqual(before);
 });
 it("copies reference only a previous date for the same account, version and currency",()=>{
  const base=save(initial(),"a",.5,date,now),source=base.days![0];
  const future=saveRiskDay(base,{accountId:"a",date:"2026-12-01",timezone:"UTC",currency:"USD",assignmentId:source.assignmentId,versionId:source.versionId,overrides:structuredClone(source.overrides),copiedFrom:source.id},now,uuid);
  expect(future.days![1].copiedFrom).toBe(source.id);expect(future.days![0]).toEqual(source);
  expect(()=>parseRiskBundle({...future,days:future.days!.map(day=>day.id===source.id?{...day,accountId:"b"}:day)})).toThrow("invalid");
 });
 it("persists per-account days across reload and concurrent CAS writes",async()=>{
  const name=`risk-day-${uuid()}`,db=new RiskStore(name);await db.change("guest",0,()=>initial());
  const results=await Promise.allSettled([db.change("guest",1,bundle=>save(bundle,"a")),new RiskStore(name).change("guest",1,bundle=>save(bundle,"b",1))]);expect(results.filter(row=>row.status==="fulfilled")).toHaveLength(1);
  const loaded=await new RiskStore(name).read("guest");expect(loaded.bundle.days).toHaveLength(1);expect(loaded.pending).toEqual([]);expect((await db.read("account:11111111-1111-4111-8111-111111111111")).bundle.days).toBeUndefined();
 });
});
