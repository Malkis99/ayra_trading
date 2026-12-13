import {test,expect} from '@playwright/test';
import {seedJournalV2} from './helpers/journal-v2';
import {ru} from '../lib/i18n/dictionaries/ru';
import {en} from '../lib/i18n/dictionaries/en';
import fs from 'node:fs';
import path from 'node:path';
const date='2026-12-01',fileName='ayra-plans-backup-december-2026-with-a-long-readable-name.json';
for(const lang of ['ru','en']as const)for(const width of [360,390,768,1024,1440])test(`Plan presentation ${lang} ${width}: disclosures, file and responsive layout`,async({page})=>{
 await page.clock.setFixedTime(new Date(date+'T12:00:00Z'));await seedJournalV2(page,lang);
 await page.addInitScript(()=>{if(sessionStorage.getItem('plan-ui'))return;sessionStorage.setItem('plan-ui','1');const raw=JSON.parse(localStorage.getItem('ayra_journal_v1')!);raw.plans=[{date:'2026-12-01',bias:[{instrument:'EURUSD',direction:'bullish'}],levels:[{instrument:'EURUSD',price:1.08}],events:[{text:'Check saved calendar'}],checklist:[{key:'events_checked',done:true}],limits:{maxTrades:3},createdAt:'2026-12-01T08:00:00Z',firstSavedAt:'2026-12-01T08:00:00Z',updatedAt:'2026-12-01T08:00:00Z'}];localStorage.setItem('ayra_journal_v1',JSON.stringify(raw))});
 await page.setViewportSize({width,height:1000});await page.goto('/journal?tab=plan');const d=lang==='ru'?ru:en;
 await page.getByTestId('plan-actions').getByRole('button',{name:d.journal.planPresentation.actions,exact:true}).click();
 const backup=page.locator('details').filter({has:page.getByText(d.journal.planBackup.title,{exact:true})}).first();
 await expect(backup.locator('summary').first()).toBeVisible();await backup.locator('summary').first().focus();await expect(backup.locator('summary').first()).toBeFocused();await page.keyboard.press('Enter');await expect(backup).toHaveAttribute('open','');
 const records=await page.evaluate(()=>JSON.parse(localStorage.getItem('ayra_journal_v1')!));
 const incoming={app:'ayra',kind:'planBackup',version:1,exportedAt:date+'T12:00:00Z',plans:[{...records.plans[0],date:'2026-11-30'}],weekPlans:[]};
 await page.getByLabel(d.journal.planBackup.import,{exact:true}).setInputFiles({name:fileName,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(incoming))});
 await expect(backup).toContainText(d.journal.planBackup.preview);
 await expect(backup).toContainText(fileName);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const folder=process.env.AYRA_PLAN_UI_SCREENS;
 if(folder&&(width===390||width===1440)){fs.mkdirSync(folder,{recursive:true});await backup.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(folder,`${lang}-${width}-backup.png`)});}
 const facts=page.getByTestId('plan-progress'),details=facts.locator('details').first();await details.locator('summary').first().focus();await page.keyboard.press('Enter');await expect(details).toHaveAttribute('open','');
 await expect(facts).toContainText(d.journal.planIdentity.riskUnknown);await expect(facts.getByRole('link',{name:lang==='ru'?/1 дек.*2026/:/Dec 1, 2026/})).toHaveAttribute('href','/journal?tab=plan&date=2026-12-01');
 const sources=facts.locator('details').filter({has:page.getByText(d.journal.planIdentity.provenance,{exact:true})}).last();await sources.locator('summary').first().focus();await page.keyboard.press('Enter');await expect(sources).toHaveAttribute('open','');await expect(sources).toContainText('plan:2026-12-01');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(folder&&(width===390||width===1440)){await facts.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(folder,`${lang}-${width}-facts.png`)});}
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('ayra_journal_v1')!))).toEqual(records);
});

test('Plan file picker opens from the keyboard and reports invalid JSON without writing records',async({page})=>{
 await seedJournalV2(page,'en');await page.setViewportSize({width:360,height:900});await page.goto('/journal?tab=plan');
 await page.getByTestId('plan-actions').getByRole('button',{name:en.journal.planPresentation.actions,exact:true}).click();
 await page.getByText(en.journal.planBackup.title,{exact:true}).click();
 const records=await page.evaluate(()=>localStorage.getItem('ayra_journal_v1'));
 const button=page.getByRole('button',{name:en.journal.planBackup.import,exact:true});
 await expect(button).toBeEnabled();await button.focus();await expect(button).toBeFocused();
 const chooser=page.waitForEvent('filechooser');await page.keyboard.press('Enter');
 await (await chooser).setFiles({name:'invalid-plans.json',mimeType:'application/json',buffer:Buffer.from('{invalid')});
 await expect(page.getByText('invalid-plans.json',{exact:true})).toBeVisible();
 await expect(page.getByRole('alert').filter({hasText:en.journal.planBackup.failed})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('ayra_journal_v1'))).toBe(records);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
