import "fake-indexeddb/auto";
import { describe,expect,it } from "vitest";
import type { Account,Trade } from "../types";
import { assignRisk,saveRiskSystem,parseRiskBundle } from "./model";
import { emptyRiskBundle,type RiskRule } from "./types";
import { appendRiskReceipt,buildRiskReceipt,confirmRiskRule,latestRiskReceipts } from "./receipts";
import { receiptMatchesTrade } from "./trade-receipt";
import { RiskStore } from "./store";
import { mergeRiskImport } from "./transfer";
const now="2026-11-29T12:00:00Z",openedAt="2026-11-29T13:00:00Z";
const account:Account={id:"main",name:"Main",type:"personal",currency:"EUR",platform:"manual",createdAt:now};
const trade:Trade={id:"trade",accountId:"main",instrument:"EURUSD",direction:"long",openedAt,status:"open",result:"breakeven",riskPercent:1,riskAmount:100,fees:10,pnlMoney:0,emotions:[],mistakes:[],createdAt:openedAt,updatedAt:openedAt,schemaVersion:6,source:"manual",verification:"unverified"};
const auto:RiskRule={id:"cap",kind:"tradeRisk",category:"capital",name:"",description:"",enabled:true,mode:"automatic",reaction:"record",value:1,unit:"percent"};
const manual:RiskRule={id:"manual",kind:"custom",category:"strategy",name:"My setup",description:"",enabled:true,mode:"manual",reaction:"review"};
const uuid=()=>crypto.randomUUID();
function bundle(){const created=saveRiskSystem(emptyRiskBundle(),null,"System","",[auto,manual],false,now,uuid);return assignRisk(created,account.id,created.systems[0].versions[0].id,now,now,uuid);}
const context={account,trade,trades:[],timezone:"Europe/London"};
describe("risk receipt history and transfer",()=>{
 it("captures source inputs and hash, while older/unassigned trades get no fabricated history",async()=>{
  const receipt=(await buildRiskReceipt(bundle(),context,openedAt,uuid))!;
  expect(receipt.checks.map(row=>row.state)).toEqual(["passed","pending"]);
  expect(receipt.inputs.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(receipt.inputs.trade).toMatchObject({riskAmount:100,pnlMoney:0});
  expect(receipt.inputs.trade).not.toHaveProperty("notes");
  expect(await buildRiskReceipt(bundle(),{...context,trade:{...trade,openedAt:"2026-11-28T12:00:00Z"}},openedAt,uuid)).toBeNull();
  expect(await buildRiskReceipt(bundle(),{...context,account:{...account,id:"other"}},openedAt,uuid)).toBeNull();
 });
 it("manual confirmations append history, reject auto override and stale parent, and survive new versions",async()=>{
  const first=bundle(),receipt=(await buildRiskReceipt(first,context,openedAt,uuid))!;
  const saved=appendRiskReceipt(first,receipt),confirmed=confirmRiskRule(saved,receipt.id,manual.id,"passed",openedAt,uuid);
  expect(saved.receipts[0].checks[1].state).toBe("pending");
  expect(latestRiskReceipts(confirmed,account.id)[0].checks[1]).toMatchObject({state:"passed",reason:"selfReport"});
  expect(()=>confirmRiskRule(saved,receipt.id,auto.id,"passed",openedAt,uuid)).toThrow("invalid");
  expect(()=>confirmRiskRule(confirmed,receipt.id,manual.id,"violated",openedAt,uuid)).toThrow("conflict");
  const revised=saveRiskSystem(confirmed,first.systems[0].id,"Revised","",[{...auto,value:.5}],false,openedAt,uuid);
  expect(latestRiskReceipts(revised,account.id)[0].versionId).toBe(first.systems[0].versions[0].id);
  expect(revised.receipts).toEqual(confirmed.receipts);
 });
 it("does not duplicate an unchanged check after edit; changed inputs append a superseding event",async()=>{
  let document=bundle();const receipt=(await buildRiskReceipt(document,context,openedAt,uuid))!;document=appendRiskReceipt(document,receipt);
  const same=await buildRiskReceipt(document,{...context,trades:[trade]},openedAt,uuid);expect(same?.id).toBe(receipt.id);
  const changed=(await buildRiskReceipt(document,{...context,trade:{...trade,riskPercent:2}},openedAt,uuid))!;
  expect(changed.parentId).toBe(receipt.id);expect(changed.checks[0].state).toBe("violated");
  document=appendRiskReceipt(document,changed);expect(latestRiskReceipts(document,account.id)).toHaveLength(1);
  expect(()=>parseRiskBundle({...document,receipts:document.receipts.map(row=>row.id===receipt.id?{...row,parentId:changed.id}:row)})).toThrow("invalid");
 });
 it("prepared intent is durable but never a confirmed receipt; finish is atomic with outbox",async()=>{
  const db=new RiskStore(`risk-receipt-${uuid()}`),space="account:11111111-1111-4111-8111-111111111111",document=bundle();
  await db.change(space,0,()=>document);
  const receipt=(await buildRiskReceipt(document,context,openedAt,uuid))!;
  await db.stageReceipt(space,receipt);
  expect((await db.read(space)).bundle.receipts).toEqual([]);expect((await db.read(space)).receiptIntents).toHaveLength(1);
  expect(receiptMatchesTrade(receipt,trade)).toBe(true);expect(receiptMatchesTrade(receipt,{...trade,riskAmount:200})).toBe(false);
  await expect(db.finishReceipt(space,receipt,()=>false)).rejects.toThrow("scope");
  expect((await db.read(space)).receiptIntents).toHaveLength(1);
  const completed=await db.finishReceipt(space,receipt);expect(completed.bundle.receipts).toHaveLength(1);expect(completed.receiptIntents).toEqual([]);expect(completed.pending.at(-1)?.changes[0].kind).toBe("receipt");
 });
 it("additive import keeps unknown fields, IDs/history and rejects conflicts or missing Journal references",async()=>{
  const document=bundle(),receipt=(await buildRiskReceipt(document,context,openedAt,uuid))!,exported=appendRiskReceipt({...document,future:{keep:true}},receipt);
  const imported=mergeRiskImport(emptyRiskBundle(),exported,[account.id],[trade.id]);expect(imported.future).toEqual({keep:true});expect(imported.receipts).toEqual(exported.receipts);
  expect(mergeRiskImport(imported,exported,[account.id],[trade.id])).toEqual(imported);
  expect(()=>mergeRiskImport(emptyRiskBundle(),exported,[],[])).toThrow("missing");
  expect(()=>mergeRiskImport(imported,{...exported,systems:exported.systems.map(system=>({...system,name:"Overwrite"}))},[account.id],[trade.id])).toThrow("conflict");
 });
});
