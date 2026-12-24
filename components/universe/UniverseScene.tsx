"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import { TITLES_CATALOG } from "@/lib/titles";
import { buildUniverseAccount, readSceneMessage } from "@/lib/universe-account";

const SCENE_URL = "/universe-scene/index.html";
/** After sign-in the post-login router brings the person back here and the character appears at once. */
const RETURN_URL = "/universe?enter=1";

/**
 * The 3D Universe on the whole screen. The scene is a static page of this site in a frame; it never sees the password or
 * the session: signing in stays on /login, and the scene gets only the passport data (lib/universe-account.ts).
 */
export function UniverseScene() {
  const router = useRouter();
  const enter = useSearchParams().get("enter") === "1";
  const { dict, lang } = useApp();
  const { user, profile, activeSpaceId, isSpaceReady } = useAuth();
  const { gameState, isLoaded } = useGame();
  const { trades } = useJournal();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const appearRef = useRef(enter);
  const [sceneReady, setSceneReady] = useState(false);

  const nickname = profile?.nickname?.trim() || "";
  // never the guest's or the previous account's progress: only once storage has switched to this account's space
  const ownData = Boolean(user) && isLoaded && isSpaceReady && activeSpaceId === `account:${user?.id}`;
  const tradesCount = trades.length;
  const account = useMemo(() => {
    if (!ownData || !nickname) return null;
    const title = TITLES_CATALOG.find((t) => t.id === gameState.selectedTitle);
    const names = dict.titles.byId as Record<string, string>;
    return buildUniverseAccount({ nickname, title: (title && names[title.id]) || "", state: gameState, tradesCount });
  }, [ownData, nickname, gameState, tradesCount, dict]);

  const send = useCallback(() => {
    const appear = Boolean(account) && appearRef.current;
    frameRef.current?.contentWindow?.postMessage({ ayra: "account", account, appear }, window.location.origin);
    if (appear) appearRef.current = false;
  }, [account]);

  useEffect(() => {
    if (sceneReady) send();
  }, [sceneReady, send]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frameRef.current?.contentWindow) return;
      const message = readSceneMessage(e.data);
      if (message === "ready") setSceneReady(true);
      else if (message === "login") router.push(`/login?next=${encodeURIComponent(RETURN_URL)}`);
      else if (message === "exit") router.push("/");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [router]);

  return (
    <iframe
      ref={frameRef}
      // `ready` can be sent before this component listens: a finished load counts as ready too
      onLoad={() => setSceneReady(true)}
      src={`${SCENE_URL}?host=1&lang=${lang}`}
      title={dict.universe.frameTitle}
      className="fixed inset-0 h-full w-full border-0 bg-[#05030B]"
    />
  );
}
