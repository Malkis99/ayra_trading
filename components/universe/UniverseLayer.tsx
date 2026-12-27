"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { useGame } from "@/lib/game-context";
import { useJournal } from "@/lib/journal/context";
import { TITLES_CATALOG } from "@/lib/titles";
import { buildUniverseAccount, readSceneMessage } from "@/lib/universe-account";
import { finishUniverse, leaveUniverse, useUniverseLayer } from "@/lib/universe-layer";
import { dropEmber, handOverEmber } from "@/components/universe/ember";
import { findAppRoot, unfoldApp } from "@/components/universe/unfold";

const SCENE_URL = "/universe-scene/index.html";
/** After sign-in the post-login router brings the person back here and the character appears at once. */
const RETURN_URL = "/universe?enter=1";
/** The world of Trading is this site itself: the flight lands on Home. */
const TRADING_URL = "/";
/** The page gets this long to paint before the way out opens; and no longer than that if it never shows up. */
const PAINT_MS = 350;
/** Set on <html> while a card of the scene is open: the companion steps aside, so that it never covers the card's buttons (Shell). */
const CARD_MARK = "data-universe-card";
const PAGE_LIMIT_MS = 4000;
/** Whatever happens to the scene, the site must not stay covered. */
const FLIGHT_LIMIT_MS = 25000;

/**
 * The 3D Universe on the whole screen, over the pages (lib/universe-layer.ts says when). The scene is a static page of this site in a frame; it never sees the password or
 * the session: signing in stays on /login, and the scene gets only the passport data (lib/universe-account.ts).
 */
export function UniverseLayer() {
  const layer = useUniverseLayer();
  return layer.mode === "off" ? null : <UniverseFrame key={layer.key} appear={layer.appear} back={layer.back} leaving={layer.mode === "leaving"} />;
}

function UniverseFrame({ appear: enter, back, leaving }: { appear: boolean; back: boolean; leaving: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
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

  const tell = useCallback((type: "reveal") => {
    frameRef.current?.contentWindow?.postMessage({ ayra: type }, window.location.origin);
  }, []);

  useEffect(() => dropEmber, []);
  useEffect(() => () => document.documentElement.removeAttribute(CARD_MARK), []);

  useEffect(() => {
    if (!leaving) return;
    const limit = window.setTimeout(finishUniverse, FLIGHT_LIMIT_MS);
    return () => window.clearTimeout(limit);
  }, [leaving]);

  // the page under the tunnel has changed: once it is painted, the scene may open the way out
  useEffect(() => {
    if (!leaving || pathname === "/universe") return;
    const started = Date.now();
    let painted = 0;
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (!painted && findAppRoot()) painted = now;
      if ((painted && now - painted >= PAINT_MS) || now - started >= PAGE_LIMIT_MS) {
        window.clearInterval(timer);
        tell("reveal");
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [leaving, pathname, tell]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frameRef.current?.contentWindow) return;
      const message = readSceneMessage(e.data);
      if (message === "ready") setSceneReady(true);
      else if (message === "shown") handOverEmber();
      else if (message === "login") router.push(`/login?next=${encodeURIComponent(RETURN_URL)}`);
      else if (message === "exit") router.push("/");
      else if (message === "card") document.documentElement.setAttribute(CARD_MARK, "");
      else if (message === "nocard") document.documentElement.removeAttribute(CARD_MARK);
      else if (message === "warp") router.prefetch(TRADING_URL);
      else if (message === "enter") {
        leaveUniverse();
        router.push(TRADING_URL);
      } else if (message === "opening") {
        const root = findAppRoot();
        if (root) unfoldApp(root);
      } else if (message === "done") finishUniverse();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [router]);

  return (
    <iframe
      ref={frameRef}
      // `ready` can be sent before this component listens: a finished load counts as ready too
      onLoad={() => setSceneReady(true)}
      src={`${SCENE_URL}?host=1&lang=${lang}${back ? "&back=1" : ""}`}
      title={dict.universe.frameTitle}
      // the scene has sound: a tap already made on the site is enough for it to start
      allow="autoplay"
      // the same scheme as inside the scene: otherwise the browser paints the frame opaque and the site cannot show through
      style={{ colorScheme: "dark" }}
      className={`fixed inset-0 h-full w-full border-0 ${leaving ? "z-[90]" : "z-40 bg-[#05030B]"}`}
    />
  );
}
