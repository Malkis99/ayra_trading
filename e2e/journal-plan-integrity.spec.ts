import {test,expect,type Page} from '@playwright/test';
import {seedJournalV2} from './helpers/journal-v2';
import {migrateJournalData} from '../lib/journal/repository';
import {ru} from '../lib/i18n/dictionaries/ru';
import {en} from '../lib/i18n/dictionaries/en';
import fs from 'node:fs';
import path from 'node:path';
const date='2026-12-01';
const records=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('ayra_journal_v1')!));
// XP, Coins and achievements as saved; GameProvider writes the loaded state back once it has loaded (lib/game-context.tsx
// reloadGameState) — the seed has none of them, so they exist only from then on.
const wealthOf=(page:Page)=>page.evaluate(()=>{const g=JSON.parse(localStorage.getItem('ayra_demo_v1')!);return [g.xp,g.coins,g.achievements]});
const save=(page:Page)=>expect(page.getByTestId('plan-save-status')).toHaveText(ru.journal.planWorkspace.saved);
async function seed(page:Page,lang='ru'){
 await page.clock.setFixedTime(new Date(date+'T12:00:00Z'));await seedJournalV2(page,lang);
 await page.addInitScript(()=>{if(sessionStorage.getItem('j23'))return;sessionStorage.setItem('j23','1');const raw=JSON.parse(localStorage.getItem('ayra_journal_v1')!);raw.plans=[{date:'2026-12-01',bias:[],levels:[],events:[],checklist:[{key:'events_checked',done:false}],note:'Original',createdAt:'2026-12-01T08:00:00Z',updatedAt:'2026-12-01T08:00:00Z',futureMetadata:{keep:true}}];localStorage.setItem('ayra_journal_v1',JSON.stringify(raw));});
}
test('two tabs merge different fields and retain unknown metadata; same field stays conflicted',async({page,context})=>{
 await seed(page);await page.goto('/journal?tab=plan');const b=await context.newPage();await b.clock.setFixedTime(new Date(date+'T12:00:00Z'));await b.goto('/journal?tab=plan');
 await page.getByPlaceholder(ru.journal.tradingPlan.notePlaceholder).fill('New A');await save(page);
 await b.locator('#plan-checklist').getByRole('checkbox').first().check();await save(b);
 expect((await records(page)).plans[0]).toMatchObject({note:'New A',checklist:[{done:true}],futureMetadata:{keep:true}});
 await page.reload();await b.reload();
 // Hold the actual application lock until both writes are queued: deterministic concurrent conflict, not a sleep.
 await page.evaluate(async()=>{await new Promise<void>(ready=>{void navigator.locks.request('ayra:journal-plan:guest',()=>new Promise<void>(release=>{(window as Window & {j23Unlock?:()=>void}).j23Unlock=release;ready()}))})});
 await b.getByPlaceholder(ru.journal.tradingPlan.notePlaceholder).fill('Second B');await page.getByPlaceholder(ru.journal.tradingPlan.notePlaceholder).fill('Second A');
 await expect.poll(async()=>page.evaluate(async()=>(await navigator.locks.query()).pending?.filter(lock=>lock.name==='ayra:journal-plan:guest').length??0)).toBe(2);
 await page.evaluate(()=>(window as Window & {j23Unlock?:()=>void}).j23Unlock?.());
 await expect.poll(async()=>[await page.getByTestId('plan-save-status').innerText(),await b.getByTestId('plan-save-status').innerText()].sort()).toEqual([ru.journal.planWorkspace.saved,ru.journal.planWorkspace.conflict].sort());
 const winner=(await records(page)).plans[0].note;expect(['Second A','Second B']).toContain(winner);
 const conflicted=await page.getByTestId('plan-save-status').innerText()===ru.journal.planWorkspace.conflict?page:b;
 await conflicted.getByRole('button',{name:ru.journal.planWorkspace.loadSaved,exact:true}).click();await expect(conflicted.getByPlaceholder(ru.journal.tradingPlan.notePlaceholder)).toHaveValue(winner);

});
test('failed local storage write recovers the durable draft after reload',async({page})=>{
 await seed(page);await page.goto('/journal?tab=plan');await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='ayra_journal_v1')throw new DOMException('Denied','QuotaExceededError');original.call(this,k,v)}});
 await page.getByPlaceholder(ru.journal.tradingPlan.notePlaceholder).fill('Durable recovery');await expect(page.getByTestId('plan-save-status')).toHaveText(ru.journal.planWorkspace.error);
 await page.reload();await page.getByRole('button',{name:ru.journal.planWorkspace.recover+' · '+date,exact:true}).click();await save(page);await page.reload();await expect(page.getByPlaceholder(ru.journal.tradingPlan.notePlaceholder)).toHaveValue('Durable recovery');
});
test('Plan backup adds only new dates, retains conflicts/tombstones and never awards',async({page})=>{
 await seed(page);await page.goto('/journal?tab=plan');const before=migrateJournalData(await records(page));
 // the starting XP/Coins are read once the game state has loaded, not before (it used to read the seed: undefined)
 await expect.poll(async()=>(await wealthOf(page)).slice(0,2).map(v=>typeof v)).toEqual(['number','number']);const wealth=await wealthOf(page);
 await page.getByTestId('plan-actions').getByRole('button',{name:ru.journal.planPresentation.actions,exact:true}).click();
 await page.getByText(ru.journal.planBackup.title,{exact:true}).click();const p=before.plans[0],backup={app:'ayra',kind:'planBackup',version:1,exportedAt:date+'T12:00:00Z',plans:[{...p,note:'Do not overwrite'},{...p,date:'2026-11-30'},{...p,date:'2026-11-29',deletedAt:p.updatedAt}],weekPlans:[]};
 await page.getByLabel(ru.journal.planBackup.import).setInputFiles({name:'plans.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await expect(page.getByText(ru.journal.planBackup.conflict,{exact:false})).toBeVisible();await page.getByRole('button',{name:ru.journal.planBackup.restore,exact:true}).click();await expect(page.getByText(ru.journal.planBackup.saved,{exact:true})).toBeVisible();
 const after=await records(page);expect(after.plans).toHaveLength(2);expect(after.plans.find((p:{date:string})=>p.date===date)).toEqual(before.plans[0]);expect(after.trades).toEqual(before.trades);
 expect(await wealthOf(page)).toEqual(wealth);
});
for(const lang of ['ru','en']as const)for(const width of [360,390,768,1024,1440])test(`plan evidence ${lang} ${width}: keyboard, no overflow, shared source`,async({page})=>{
 await seed(page,lang);await page.setViewportSize({width,height:1000});await page.goto('/journal?tab=plan');const d=lang==='ru'?ru:en;
 await expect(page.getByTestId('plan-progress')).toContainText(d.journal.planIdentity.definition);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const weekly=page.getByRole('radio',{name:d.journal.tradingPlan.weekTab,exact:true});await weekly.focus();await page.keyboard.press('Space');await expect(weekly).toHaveAttribute('aria-checked','true');await expect(page.getByTestId('plan-progress')).toBeVisible();
 if(process.env.AYRA_J23_SCREENS&&(width===390||width===1440)){await page.getByRole('radio',{name:d.journal.tradingPlan.dayTab,exact:true}).click();fs.mkdirSync(process.env.AYRA_J23_SCREENS,{recursive:true});await page.screenshot({path:path.join(process.env.AYRA_J23_SCREENS,`${lang}-${width}-plan.png`),fullPage:true});await page.goto('/journal?tab=dashboard');await expect(page.getByTestId('plan-progress')).toBeVisible();await page.getByTestId('plan-progress').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(process.env.AYRA_J23_SCREENS,`${lang}-${width}-dashboard.png`),fullPage:true});}
});
