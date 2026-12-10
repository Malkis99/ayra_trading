"use client";

import React, { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { Heart, UserCheck, Users } from "lucide-react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useAuth } from "@/lib/auth/auth-context";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { AppStorage } from "@/lib/storage";
import { subscribeSocial } from "@/lib/storage/social";
import { Modal, cn } from "@/components/ui";
import { canSeeSocialCounts, readSocialCounts, formatSocialCount, localProfileId } from "@/lib/social/repository";
import { formatString } from "@/lib/i18n";
import type { SocialReading } from "@/lib/social/types";
import presentation from "./ProfilePresentation.module.css";

type ListKind = "followers" | "following";
type View = SocialReading | { status: "loading"; counts: null };
const LOADING = JSON.stringify({ reading: { status: "loading", counts: null } });
const subscribeOwner = (notify: () => void) => spaceTabChannel.subscribe(notify);
const serverOwner = () => "guest";
const serverSnapshot = () => LOADING;

/** Device observations only. Missing/error is not zero; there is no verified server profile directory yet. */
export function SocialStats({ viewerId, compact = false }: { viewerId?: string | null; compact?: boolean }) {
  const { dict, lang } = useApp();
  const { gameState } = useGame();
  const { user, activeSpaceId, isSpaceReady, isLoading, authGeneration } = useAuth();
  const owner = useSyncExternalStore(subscribeOwner, () => AppStorage.getActiveSpaceId(), serverOwner);
  const ownerId = localProfileId(user?.id), s = dict.profile.social, sourceId = useId();
  const ready = isSpaceReady && !isLoading && activeSpaceId === owner && (owner === "guest" ? !user : owner === `account:${user?.id}`);
  const [refresh, setRefresh] = useState(0);
  const subscribe = useCallback((notify: () => void) => subscribeSocial(owner, notify), [owner]);
  // Primitive snapshots satisfy useSyncExternalStore. No awaited answer can restore an old account's values.
  const snapshot = useCallback(() => ready ? JSON.stringify({ owner, generation: authGeneration, refresh, reading: readSocialCounts(owner, ownerId) }) : LOADING,
    [ready, owner, ownerId, authGeneration, refresh]);
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const view = useMemo(() => (JSON.parse(raw) as { reading: View }).reading, [raw]);
  const [list, setList] = useState<{ owner: string; generation: number; kind: ListKind } | null>(null);
  useEffect(() => setList(null), [owner, authGeneration]);
  const visibility = gameState.profileDetails?.visibility;
  const viewer = viewerId === undefined ? ownerId : viewerId;
  if (!canSeeSocialCounts(viewer, ownerId, visibility)) return null;
  const messages = { loading: s.loading, known: s.deviceOnly, unknown: view.status === "unknown" && view.reason === "version" ? s.version : s.unknown, unavailable: s.unavailable, error: s.error };
  const message = messages[view.status];
  const kind = list?.kind ?? "followers";
  const item = (key: ListKind | "likes", Icon: typeof Users, label: string) => {
    const value = view.status === "known" ? formatSocialCount(view.counts[key], lang) : "—";
    const body = <>
      <span className={`${compact ? presentation.socialLabel : "flex items-center gap-1.5"} text-[11px] text-mu`}><Icon size={13} className="text-vi" aria-hidden="true" /><span>{label}</span></span>
      <span className={`${presentation.socialValue} text-lg font-semibold tabular-nums text-tx`} data-testid={`social-${key}`}>{value}</span>
    </>;
    const cls = compact ? presentation.socialItem : "flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-xl border border-line/70 bg-s2/40 px-3 py-2 text-left";
    const name = `${label}: ${view.status === "known" ? value : message}`;
    return key === "likes" ? <div key={key} role="group" aria-label={name} aria-describedby={sourceId} className={cls}>{body}</div> :
      <button key={key} type="button" onClick={() => setList({ owner, generation: authGeneration, kind: key })} aria-label={name} aria-describedby={sourceId} aria-haspopup="dialog"
        className={cn(cls, "transition hover:border-vi/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi")}>{body}</button>;
  };
  return <section aria-label={s.title} aria-busy={view.status === "loading"} data-testid="social-stats" data-state={view.status} data-source="device" className="space-y-1.5">
    <div aria-live="polite" aria-atomic="true" className={compact ? presentation.socialGrid : "flex gap-2"}>
      {item("followers", Users, s.followers)}{item("following", UserCheck, s.following)}{item("likes", Heart, s.likes)}
    </div>
    <p id={sourceId} role="status" aria-live="polite" aria-atomic="true" className="min-h-8 text-[11px] leading-4 text-mu" data-testid="social-source">{message}</p>
    {visibility === "hidden" && <p className="text-[11px] text-mu">{s.hiddenNote}</p>}
    <Modal isOpen={!!list && ready && list.owner === owner && list.generation === authGeneration} onClose={() => setList(null)} title={kind === "following" ? s.following : s.followers}
      closeLabel={s.close} size="sm" sheetOnMobile data-testid="social-list">
      <div className="space-y-3 text-sm">
        <p>{s.noServer}</p>
        <p className="text-mu">{view.status === "known" ? formatString(s.localCount, { count: formatSocialCount(view.counts[kind], lang) }) : message}</p>
        {(view.status === "error" || view.status === "unavailable") && <button type="button" onClick={() => setRefresh(n => n + 1)} className="min-h-11 rounded-lg border border-line px-3 text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{s.retry}</button>}
      </div>
    </Modal>
  </section>;
}
