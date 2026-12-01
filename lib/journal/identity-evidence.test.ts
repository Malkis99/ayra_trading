import {it,expect} from 'vitest';
import {INITIAL_GAME_STATE,recordPlanAchievements} from '@/lib/game';
import {achievementViews,recentAchievementViews,planActionEvidence} from './identity-evidence';
import type {TradingPlan} from './types';
it('server authority never promotes an archived local flag and matches Overview/achievement views',()=>{
 const s={...INITIAL_GAME_STATE,achievements:{firstPlan:true},chronicle:[]};const remote={transferred:true,items:[{id:'firstPlan',family:'profile' as const,status:'rejected' as const,detail:{},recordedAt:null}]};
 expect(achievementViews(s,remote).find(v=>v.id==='firstPlan')?.status).toBe('rejected');expect(recentAchievementViews(s,remote)).toEqual([]);expect(recentAchievementViews(s,undefined)).toEqual([]);expect(recentAchievementViews(s,null)[0]?.id).toBe('firstPlan');
});
it('action IDs survive edits, reload, import; never pay or mutate state',()=>{
 const p:TradingPlan={date:'2026-12-01',bias:[],levels:[],events:[],checklist:[],createdAt:'2026-12-01T08:00Z',updatedAt:'2026-12-01T08:00Z',firstSavedAt:'2026-12-01T08:00Z'};
 const before=JSON.stringify(p),a=planActionEvidence([p],'A','local'),b=planActionEvidence([{...p,updatedAt:'2026-12-01T09:00Z',note:'edit'}],'A','local');expect(a[0].id).toBe(b[0].id);expect(a[0].sourceVersion).not.toBe(b[0].sourceVersion);expect(a.every(e=>e.rewardEligible===false)).toBe(true);expect(planActionEvidence([p],'B','local')[0].id).not.toBe(a[0].id);expect(JSON.stringify(p)).toBe(before);
 const once=recordPlanAchievements({...INITIAL_GAME_STATE},[p]).state;expect(recordPlanAchievements(once,[p]).newlyUnlocked).toEqual([]);
});
