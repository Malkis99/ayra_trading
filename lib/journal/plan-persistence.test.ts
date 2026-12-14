import 'fake-indexeddb/auto';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {mergePlan,PlanConflict,ReliablePlanQueue,planDrafts} from './plan-persistence';
import {entryVersion} from './cloud/records';
import {AppStorage} from '@/lib/storage';
import {LocalStorageJournalRepository} from './repository';
import type {TradingPlan,WeekPlan} from './types';
const p:TradingPlan={date:'2026-12-01',bias:[],levels:[],events:[],checklist:[],createdAt:'2026-12-01T08:00:00Z',updatedAt:'2026-12-01T08:00:00Z'};
let lock=Promise.resolve<unknown>(undefined);
beforeEach(()=>{localStorage.clear();AppStorage.setUserId(null);Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_name:string,fn:()=>unknown)=>{const next=lock.then(fn);lock=next.catch(()=>undefined);return next;}}});});
afterEach(async()=>{vi.restoreAllMocks();AppStorage.setUserId(null);for(const d of await planDrafts.list('guest'))await planDrafts.remove(d.id)});
describe('plan persistence',()=>{
 it('merges different fields including unknown fields; same field, deletion and arrays conflict',()=>{
  expect(mergePlan(p,{...p,note:'mine'},{...p,limits:{maxTrades:0},future:{keep:true}} as TradingPlan)).toMatchObject({note:'mine',limits:{maxTrades:0},future:{keep:true}});
  expect(()=>mergePlan({...p,note:'base'},{...p,note:'mine'},{...p,note:'theirs'})).toThrow(PlanConflict);
  expect(()=>mergePlan(p,p,null)).toThrow(PlanConflict);
  expect(()=>mergePlan(p,{...p,checklist:[{text:'A',done:true}]},{...p,checklist:[{text:'B',done:false}]})).toThrow(PlanConflict);
 });
 it('two queued tabs preserve independent changes atomically',async()=>{
  const repo=new LocalStorageJournalRepository(),base=repo.saveTradingPlan(p);
  const a=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),()=>{},()=>{});
  const b=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),()=>{},()=>{});
  a.observe(base);b.observe(base);a.enqueue({...base,note:'A'});b.enqueue({...base,limits:{maxTrades:0}});
  expect(await Promise.all([a.flush(),b.flush()])).toEqual([true,true]);expect(repo.getTradingPlan(p.date)).toMatchObject({note:'A',limits:{maxTrades:0}});
 });
 it('keeps both versions and a durable draft for same-field conflict, including reload',async()=>{
  const repo=new LocalStorageJournalRepository(),base=repo.saveTradingPlan({...p,note:'base'}),state=vi.fn();
  const queue=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),state,()=>{});
  queue.observe(base);queue.enqueue({...base,note:'mine'});repo.saveTradingPlan({...base,note:'theirs'});
  expect(await queue.flush()).toBe(false);expect(state).toHaveBeenLastCalledWith('conflict');expect(repo.getTradingPlan(p.date)?.note).toBe('theirs');expect((await planDrafts.list('guest')).some(d=>'note' in d.value && d.value.note==='mine')).toBe(true);
 });
 it('retains drafts on owner change and on quota error without false Saved',async()=>{
  const repo=new LocalStorageJournalRepository(),state=vi.fn();const queue=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),state,()=>{});
  queue.enqueue(p);AppStorage.setUserId('00000000-0000-4000-8000-00000000000a');expect(await queue.flush()).toBe(false);expect(await planDrafts.list('guest')).toHaveLength(1);expect(repo.getTradingPlan(p.date)).toBeNull();
  AppStorage.setUserId(null);vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('quota')});expect(await queue.flush()).toBe(false);expect(state).not.toHaveBeenCalledWith('saved');
 });
 it('serializes rapid changes and supports the Weekly contract',async()=>{
  const repo=new LocalStorageJournalRepository(),week:WeekPlan={weekStartDate:'2026-11-30',goals:[],createdAt:p.createdAt,updatedAt:p.updatedAt};
  const queue=new ReliablePlanQueue('week','guest',key=>repo.getWeekPlan(key),value=>repo.saveWeekPlan(value),()=>{},()=>{});
  queue.enqueue({...week,focus:'one'});const first=queue.flush();queue.enqueue({...week,focus:'two'});expect(await first).toBe(true);expect(await queue.flush()).toBe(true);expect(repo.getWeekPlan(week.weekStartDate)?.focus).toBe('two');
 });
 it('an ended editor cannot write on A → B → A, and durable recovery remains explicit',async()=>{
  const repo=new LocalStorageJournalRepository(),state=vi.fn();const queue=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),state,()=>{});
  queue.enqueue(p);queue.stop();AppStorage.setUserId('00000000-0000-4000-8000-00000000000a');AppStorage.setUserId(null);
  expect(await queue.flush()).toBe(false);expect(repo.getTradingPlan(p.date)).toBeNull();expect(await planDrafts.list('guest')).toHaveLength(1);expect(state).not.toHaveBeenCalledWith('saved');
 });
 it('same clock on independent devices cannot identify two different plan writes as the same version',()=>{
  const a={table:'journal_day_plans' as const,id:p.date,record:{...p,planRevision:crypto.randomUUID()}},b={...a,record:{...p,planRevision:crypto.randomUUID()}};
  expect(entryVersion(a)).not.toBe(entryVersion(b));expect(entryVersion({...a,record:p as unknown as Record<string,unknown>})).toBe(p.updatedAt+'|');
 });
 it('refuses unlocked writes; failed delete never reports success',async()=>{
  Object.defineProperty(navigator,'locks',{configurable:true,value:undefined});const repo=new LocalStorageJournalRepository(),state=vi.fn();
  const queue=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),state,()=>{});queue.enqueue(p);expect(await queue.flush()).toBe(false);expect(repo.getTradingPlan(p.date)).toBeNull();
  repo.saveTradingPlan(p);vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('quota')});expect(()=>repo.deleteTradingPlan(p.date)).toThrow();
 });
 it('never writes a damaged review: the save is refused, the stored plan and the draft are kept (PLAN-SAFETY FIX-01)',async()=>{
  const repo=new LocalStorageJournalRepository(),base=repo.saveTradingPlan(p),state=vi.fn();
  const queue=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),state,()=>{});
  queue.observe(base);
  for(const review of [{rating:3,followedPlan:'yes',emotions:[],lesson:{toString:null}},{rating:3,followedPlan:'yes',emotions:[],completedAt:{}},{rating:3,followedPlan:'yes',emotions:[],completedAt:'garbage'}]){
   queue.enqueue({...base,review} as unknown as TradingPlan);expect(await queue.flush()).toBe(false);expect(state).toHaveBeenLastCalledWith('error');
   expect(repo.getTradingPlan(p.date)).toEqual(base);expect((await planDrafts.list('guest')).length).toBeGreaterThan(0);
  }
  queue.enqueue({...base,review:{rating:3,followedPlan:'yes',emotions:[],lesson:'Fixed',completedAt:'2026-12-01T20:00:00.000Z'}});
  expect(await queue.flush()).toBe(true);expect(repo.getTradingPlan(p.date)?.review).toMatchObject({lesson:'Fixed',completedAt:'2026-12-01T20:00:00.000Z'});
 });
 it('audit (atomic state): a stored plan damaged while the editor save waits for the lock is not written',async()=>{
  const repo=new LocalStorageJournalRepository(),base=repo.saveTradingPlan({...p,note:'base'}),state=vi.fn();
  const queue=new ReliablePlanQueue('day','guest',key=>repo.getTradingPlan(key),value=>repo.saveTradingPlan(value),state,()=>{});
  queue.observe(base);queue.enqueue({...base,note:'mine'});
  let release!:()=>void;await new Promise<void>(ready=>{void navigator.locks.request('ayra:journal-plan:guest',()=>new Promise<void>(r=>{release=r;ready()}))});
  const pending=queue.flush();
  const raw=JSON.parse(localStorage.getItem('ayra_journal_v1')!);raw.plans[0].review={rating:3,followedPlan:'yes',emotions:[],lesson:{toString:null}};localStorage.setItem('ayra_journal_v1',JSON.stringify(raw));
  const before=JSON.stringify(repo.getTradingPlan(p.date));release();
  expect(await pending).toBe(false);expect(state).toHaveBeenLastCalledWith('error');expect(JSON.stringify(repo.getTradingPlan(p.date))).toBe(before);
  expect((await planDrafts.list('guest')).some(d=>'note' in d.value&&d.value.note==='mine')).toBe(true);
 });
});

