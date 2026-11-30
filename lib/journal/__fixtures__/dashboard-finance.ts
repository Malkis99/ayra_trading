import type { Account, Trade } from "../types";
/** Invented test data shaped like the reported issue; no copied production trade records. */
export const financeAccount: Account={id:"finance-usd",name:"Synthetic USD",type:"personal",currency:"USD",startBalance:10000,platform:"manual",createdAt:"2026-01-01T00:00:00Z"};
const profits=[200,150,125,110,90,80,70,65,55,50,-50,-40,-35,-30,-28,-25,-23,-25.52];
export function financeFixture(completeRisk=false): Trade[] {
  return profits.map((pnl,index)=>({id:`synthetic-${index}`,accountId:financeAccount.id,instrument:["EURUSD","XAUUSD","NAS100"][index%3],direction:index%2 ? "short":"long",status:"closed",pnlMoney:pnl,
    rMultiple:completeRisk||index<11 ? pnl/100 : undefined,riskAmount:completeRisk||index<11 ? 100 : undefined,
    result:pnl>0 ? "win":"loss",emotions:[],mistakes:[],processScore:70,
    openedAt:`2026-09-${String(index+10).padStart(2,"0")}T10:00:00Z`,closedAt:`2026-10-${String(index+1).padStart(2,"0")}T12:00:00Z`,
    createdAt:"2026-10-20T00:00:00Z",updatedAt:"2026-10-20T00:00:00Z",verification:"unverified",source:"manual",schemaVersion:6}));
}
