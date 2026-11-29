import { expect,type Page } from "@playwright/test";
import { ru } from "../../lib/i18n/dictionaries/ru";
import { en } from "../../lib/i18n/dictionaries/en";
import fs from "node:fs";
export async function captureRisk(page:Page,name:string,lang="ru"){
 if(!process.env.AYRA_RISK_SCREENS)return;
 fs.mkdirSync(process.env.AYRA_RISK_SCREENS,{recursive:true});
 await page.screenshot({path:`${process.env.AYRA_RISK_SCREENS}/${lang}-${name}-${page.viewportSize()?.width??1440}.png`});
}
export const riskRoot=(page:Page)=>page.getByTestId("risk-builder");
export async function openRiskBuilder(page:Page,lang="ru"){
 const t=(lang==="ru"?ru:en).risk;
 await page.goto("/journal?tab=accounts");await page.getByRole("button",{name:t.configure,exact:true}).first().waitFor();await captureRisk(page,"accounts",lang);await page.getByRole("button",{name:t.configure,exact:true}).first().click();
 await expect(riskRoot(page).getByRole("button",{name:t.create,exact:true})).toBeVisible();
}
export async function createRiskSystem(page:Page,lang="ru",name="My personal rules",manual=true){
 const t=(lang==="ru"?ru:en).risk,root=riskRoot(page);
 await root.getByRole("button",{name:t.create,exact:true}).click();await root.getByTestId("risk-system-name").fill(name);await captureRisk(page,"new-system",lang);
 await root.getByRole("button",{name:t.addRule,exact:true}).click();
 let dialog=page.getByRole("dialog",{name:`${t.addRule} · 1/5`,exact:true});
 await captureRisk(page,"categories",lang);
 await dialog.getByRole("button",{name:t.next,exact:true}).click();
 await page.getByRole("dialog").getByRole("button",{name:t.next,exact:true}).click();
 dialog=page.getByRole("dialog");await dialog.getByLabel(t.value,{exact:true}).fill("0.5");await captureRisk(page,"risk-rule",lang);
 await dialog.getByRole("button",{name:t.next,exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:t.next,exact:true}).click();
 await page.getByRole("dialog").getByRole("button",{name:t.finish,exact:true}).click();
 if(manual){
  await root.getByRole("button",{name:t.addRule,exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:t.categories.strategy,exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:t.next,exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:t.next,exact:true}).click();
  await page.getByRole("dialog").getByLabel(t.name,{exact:true}).fill("Wait for my confirmation");
  await captureRisk(page,"manual-rule",lang);
  await page.getByRole("dialog").getByRole("button",{name:t.next,exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:t.next,exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:t.finish,exact:true}).click();
 }
 await root.getByRole("button",{name:t.save,exact:true}).click();await expect(root.getByRole("status").filter({hasText:t.saved})).toBeVisible();
}
export async function riskLocalRow(page:Page,space="guest"){
 return page.evaluate(async space=>{
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open("ayra-journal-risk-v1",1);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  return new Promise<Record<string,unknown>>((resolve,reject)=>{const tx=db.transaction("spaces","readonly"),req=tx.objectStore("spaces").get(space);req.onsuccess=()=>{db.close();resolve(req.result);};req.onerror=()=>{db.close();reject(req.error);};});
 },space);
}
