import type {GameState} from '@/lib/game';
import type {ServerAchievement} from '@/lib/server-achievements';
import {PROFILE_ACHIEVEMENTS, type ProfileAchievementId} from '@/lib/profile';
import type {TradingPlan} from './types';

export function achievementViews(state: Pick<GameState,'achievements'|'chronicle'>, server?: {transferred:boolean;items:ServerAchievement[]} | null) {
  return PROFILE_ACHIEVEMENTS.map(id=>({id,source:server===null?'local' as const:'server' as const,
    status:server===null?(state.achievements[id]?'verified' as const:null):server?.transferred?server.items.find(item=>item.id===id)?.status??null:null,
    recordedAt:server?.items.find(item=>item.id===id)?.recordedAt??null}));
}
export const displayedAchievement = (status: ReturnType<typeof achievementViews>[number]['status']) => status==='verified'||status==='legacy_accepted'||status==='pending_review';
export function recentAchievementViews(state: Pick<GameState,'achievements'|'chronicle'>,server?:{transferred:boolean;items:ServerAchievement[]}|null,limit=3) {
  const order=state.chronicle.flatMap(entry=>typeof entry!=='string'&&entry.type==='achievementUnlocked'?[entry.achievementId]:[]);
  const rows=achievementViews(state,server).filter(row=>displayedAchievement(row.status));
  return rows.sort((a,b)=>server===null ? (order.indexOf(a.id)<0?Infinity:order.indexOf(a.id))-(order.indexOf(b.id)<0?Infinity:order.indexOf(b.id)) : (b.recordedAt??'').localeCompare(a.recordedAt??'')).slice(0,limit);
}
/** Read-only source/action identity. NOT a producer, reward eligibility, payment or immutable ledger. */
export function planActionEvidence(plans:TradingPlan[],owner:string,authority:'local'|'server') {
  return plans.filter(plan=>!plan.deletedAt).flatMap(plan=>([
    ['first_save',plan.firstSavedAt],['review',plan.review?.completedAt],['preparation',plan.prepConfirmedAt],
  ] as const).flatMap(([kind,at])=>at&&Number.isFinite(Date.parse(at))?[{
    id:JSON.stringify([owner,'plan',plan.date,kind]),sourceId:`plan:${plan.date}`,sourceVersion:plan.updatedAt??'',kind,at,authority,
    rewardEligible:false as const,achievement:kind==='first_save'?'firstPlan' as ProfileAchievementId:kind==='review'?'firstReview' as ProfileAchievementId:null,
  }]:[]));
}
