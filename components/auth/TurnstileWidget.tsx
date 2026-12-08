"use client";

import React, { useEffect, useRef } from "react";

/**
 * AUTH-PR1: Cloudflare Turnstile (bot check) for sign-up, sign-in, a code sent again and «Forgot password». It only
 * produces a one-time token; the Supabase Auth server checks it (Bot and Abuse Protection). Without a site key nothing
 * is rendered and no token is needed. A token is used once: bump `resetKey` after each request to get a new one.
 */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window { turnstile?: TurnstileApi }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("turnstile_script"));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

type Props = {
  siteKey: string | null;
  /** the token, or null when there is none (not yet, expired, failed) */
  onToken: (token: string | null) => void;
  /** change it to get a fresh widget (a token is single-use) */
  resetKey?: number;
  language: "ru" | "en";
  /** shown when the check cannot load (blocked script, offline) */
  unavailableText: string;
};

export function TurnstileWidget({ siteKey, onToken, resetKey = 0, language, unavailableText }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = React.useState(false);
  const tokenCb = useRef(onToken);
  tokenCb.current = onToken;

  useEffect(() => {
    if (!siteKey || !box.current) return;
    let id: string | null = null;
    let alive = true;
    tokenCb.current(null);
    setFailed(false);
    loadScript()
      .then(() => {
        if (!alive || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, {
          sitekey: siteKey,
          theme: "dark",
          size: "flexible",
          language,
          callback: (t: string) => tokenCb.current(t),
          "expired-callback": () => tokenCb.current(null),
          "error-callback": () => tokenCb.current(null),
        });
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => {
      alive = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [siteKey, resetKey, language]);

  if (!siteKey) return null;
  return (
    <div className="space-y-1" data-testid="turnstile">
      <div ref={box} className="min-h-[65px]" />
      {failed && <p role="alert" className="text-xs text-danger" data-testid="turnstile-unavailable">{unavailableText}</p>}
    </div>
  );
}
