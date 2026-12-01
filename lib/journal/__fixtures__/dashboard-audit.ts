import type { Account, Trade } from "../types";
/** Invented, manually reconciled controls. No production records or account credentials. */
export const AUDIT_NOW="2026-11-30T12:00:00Z";
export const auditProp:Account={id:"audit-prop",name:"Audit Prop 50K",type:"prop",currency:"USD",startBalance:50000,platform:"manual",createdAt:"2026-01-01T00:00:00Z",updatedAt:"2026-11-30T00:00:00Z",propRules:{initialBalance:50000,startedAt:"2026-01-01T00:00:00Z"}};
export const auditSecond:Account={...auditProp,id:"audit-second",name:"Audit USD 25K",type:"personal",startBalance:25000,propRules:null};
export const auditEuro:Account={...auditSecond,id:"audit-euro",name:"Audit EUR 10K",currency:"EUR",startBalance:10000};
export function auditTrades():Trade[] {
  const days=["2026-10-31","2026-11-01","2026-11-02","2026-11-02","2026-11-15","2026-11-29"];
  const pnl=[500,-200,100,0,700,-100],risk=[2.5,-1,.5,0,undefined,undefined],score=[80,60,undefined,0,100,undefined],fees=[10,5,0,0,20,0];
  return days.map((date,index):Trade=>({id:`audit-${index}`,accountId:auditProp.id,instrument:index<4 ? "EURUSD":"XAUUSD",direction:index%2 ? "short":"long",status:"closed",result:pnl[index]>0 ? "win":pnl[index]<0 ? "loss":"breakeven",pnlMoney:pnl[index],rMultiple:risk[index],fees:fees[index],processScore:score[index],ruleChecks:index===0 ? {one:"passed",two:"passed"}:index===1 ? {one:"failed"}: {},openedAt:`${date}T10:00:00Z`,closedAt:`${date}T18:00:00Z`,createdAt:"2026-11-30T00:00:00Z",updatedAt:"2026-11-30T00:00:00Z",source:"manual",verification:"unverified",schemaVersion:6,emotions:[],mistakes:[]}));
}
export const auditOtherTrades=():Trade[]=>[
  {...auditTrades()[1],id:"audit-b",accountId:auditSecond.id,pnlMoney:-500,rMultiple:-1,processScore:50,ruleChecks:{},openedAt:"2026-11-28T10:00:00Z",closedAt:"2026-11-28T18:00:00Z"},
  {...auditTrades()[0],id:"audit-c",accountId:auditEuro.id,pnlMoney:200,rMultiple:1,processScore:90,ruleChecks:{},openedAt:"2026-11-27T10:00:00Z",closedAt:"2026-11-27T18:00:00Z"},
];
export const auditPhaseAccount=():Account=>({...auditProp,startBalance:100000,propRules:{initialBalance:100000,startedAt:"2026-11-15T00:00:00Z",phaseHistory:[{phaseLabel:"Archived",initialBalance:50000,startedAt:"2026-01-01T00:00:00Z",endedAt:"2026-11-15T00:00:00Z",finalBalance:50400,closedPnl:400,tradingDays:3,propRulesSnapshot:{initialBalance:50000,startedAt:"2026-01-01T00:00:00Z"}}]}});
