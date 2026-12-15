import {describe,it,expect,afterEach,vi} from 'vitest';
import {planBackup,parsePlanBackup,previewPlanRestore,additionsForRestore} from './plan-backup';
import {LocalStorageJournalRepository,migrateJournalData} from './repository';
import {planValidation} from './plan-validation';
import {AppStorage} from '@/lib/storage';
import type {TradingPlan} from './types';
const p:TradingPlan={date:'2026-12-01',bias:[],levels:[],events:[],checklist:[{key:'events_checked',done:true}],limits:{maxTrades:0},createdAt:'2026-12-01T08:00:00Z',updatedAt:'2026-12-01T08:00:00Z'};
const empty=()=>migrateJournalData({});
afterEach(()=>{localStorage.clear();AppStorage.setUserId(null);vi.restoreAllMocks()});
describe('plan backup and validation',()=>{
 it('round-trips unknown fields, old first-save absence, marks and tombstones',()=>{
  const snapshot={...empty(),plans:[{...p,extra:{future:true}}, {...p,date:'2026-11-30',deletedAt:p.updatedAt}],weekPlans:[{weekStartDate:'2026-11-30',goals:['goal'],createdAt:p.createdAt,updatedAt:p.updatedAt}]};
  expect(parsePlanBackup(JSON.parse(JSON.stringify(planBackup(snapshot)))).plans).toEqual(snapshot.plans);
  expect(parsePlanBackup(planBackup(snapshot)).plans[0].firstSavedAt).toBeUndefined();
 });
 it('previews conflicts and tombstones; additive restore never replaces/revives or pays rewards',()=>{
  const repo=new LocalStorageJournalRepository();repo.restorePlanRecords({plans:[p],weekPlans:[]});const before=repo.getTradingPlan(p.date);
  const backup=planBackup({...empty(),plans:[{...p,note:'conflicting'}, {...p,date:'2026-11-30'},{...p,date:'2026-11-29',deletedAt:p.updatedAt}]});
  expect(previewPlanRestore(repo.getAllRecords(),backup).map(r=>r.status)).toEqual(['conflict','new','tombstone']);
  expect(repo.restorePlanRecords(additionsForRestore(repo.getAllRecords(),backup))).toBe(1);expect(repo.getTradingPlan(p.date)).toEqual(before);
  expect(repo.restorePlanRecords(additionsForRestore(repo.getAllRecords(),backup))).toBe(0);expect(localStorage.getItem('ayra_demo_v1')).toBeNull();
 });
 it('rejects malformed structures, future contract versions, duplicated keys and unsafe fields',()=>{
  const backup=planBackup({...empty(),plans:[p]});
  for(const b of [{...backup,version:2},{...backup,plans:[p,p]},{...backup,plans:[{...p,checklist:[null]}]},{...backup,plans:[{...p,limits:{maxTrades:1.5}}]},{...backup,plans:[{...p,date:'2026-02-30'}]}])expect(()=>parsePlanBackup(b)).toThrow();
  expect(()=>parsePlanBackup(JSON.parse(JSON.stringify(backup).replace('"limits":','"__proto__":{},"limits":')))).toThrow();
 });
 it('validates zero distinctly from unknown; no negative caps or fractional truncation',()=>{
  expect(planValidation(p)).toEqual([]);expect(planValidation({...p,limits:{maxTrades:1.5}})).toContain('maxTrades');expect(planValidation({...p,limits:{maxRiskPerTrade:{type:'percent',value:-1}}})).toContain('maxRiskPerTrade');
 });
 it('restore stays in the target owner and does not stamp fake firstSavedAt',()=>{
  const repo=new LocalStorageJournalRepository();AppStorage.setUserId('00000000-0000-4000-8000-00000000000a');repo.restorePlanRecords({plans:[p],weekPlans:[]});expect(repo.getTradingPlan(p.date)?.firstSavedAt).toBeUndefined();
  AppStorage.setUserId(null);expect(repo.getTradingPlan(p.date)).toBeNull();
 });
 it('restore refuses a damaged review without writing it (PLAN-SAFETY FIX-01)',()=>{
  const repo=new LocalStorageJournalRepository();
  const broken=[{...p,review:{rating:3,followedPlan:'yes' as const,emotions:[],lesson:{toString:null} as never}},{...p,date:'2026-11-30',review:{rating:3,followedPlan:'yes' as const,emotions:[],completedAt:{} as never}}];
  for(const plan of broken)expect(()=>repo.restorePlanRecords({plans:[plan],weekPlans:[]})).toThrow('Invalid plan backup');
  expect(repo.getAllRecords().plans).toEqual([]);
 });
});
