"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getDictionary } from "@/lib/i18n";
import type { Language } from "@/lib/i18n/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { readDiagnosticSource } from "@/lib/storage/diagnostic-read";
import { accountFingerprint, diagnosticSnapshot, type DiagnosticSnapshot, type CloudObservation } from "@/lib/diagnostics/snapshot";
import styles from "./Diagnostics.module.css";

type Access = "loading" | "guest" | "authenticated" | "error";
export function DiagnosticsPanel({ initialLang, version, build }: { initialLang: Language; version: string; build: string | null }) {
  const [lang, setLang] = useState(initialLang);
  const d = getDictionary(lang).diagnostics;
  const [access, setAccess] = useState<Access>("loading");
  const [snapshot, setSnapshot] = useState<DiagnosticSnapshot | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [copy, setCopy] = useState<"copied" | "copyError" | null>(null);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const own = ++generation.current;
    setSnapshot(null); setAccess("loading"); setCopy(null);
    setOnline(navigator.onLine);
    const current = () => generation.current === own;
    try {
      const client = createSupabaseBrowserClient();
      if (!client) { if (current()) setAccess("guest"); return; }
      // getUser verifies the exact token; unverified cached user ids never select a space.
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (!current()) return;
      if (sessionError) { setAccess("error"); return; }
      const session = sessionData.session;
      if (!session) { setAccess("guest"); return; }
      const { data, error } = await client.auth.getUser(session.access_token);
      if (!current()) return;
      if (error || !data.user || data.user.id !== session.user.id) { setAccess("error"); return; }
      const uid = data.user.id;
      const fingerprint = await accountFingerprint(getSupabaseEnv().url, uid);
      if (!current()) return;
      const latest = await client.auth.getSession();
      if (!current()) return;
      if (latest.error || latest.data.session?.access_token !== session.access_token) { setAccess("error"); return; }
      // An independent remote source must never hold the verified local observation hostage.
      const local = diagnosticSnapshot((key) => readDiagnosticSource(uid, key), fingerprint, "loading", process.env.NEXT_PUBLIC_AYRA_SERVER_ECONOMY === "1", new Date());
      setSnapshot(local); setAccess("authenticated");
      let cloud: CloudObservation = "unavailable";
      try {
        const result = await client.from("user_features").select("cloud_sync").eq("user_id", uid).maybeSingle().retry(false);
        cloud = result.error ? "error" : result.data === null || result.data.cloud_sync === false ? "disabled" : result.data.cloud_sync === true ? "enabled" : "error";
      } catch { cloud = "unavailable"; }
      if (!current()) return;
      // Recheck after the remote read: an old answer cannot change a new owner's snapshot.
      const after = await client.auth.getSession();
      if (!current()) return;
      if (after.error || after.data.session?.access_token !== session.access_token) { setSnapshot(null); setAccess("error"); return; }
      setSnapshot({ ...local, cloud });
    } catch { if (current()) { setSnapshot(null); setAccess("error"); } }
  }, []);
  useEffect(() => {
    // Supabase invokes this callback under its auth lock; never await another auth call inside it.
    const client = createSupabaseBrowserClient();
    const fence = generation;
    let active = true;
    const sub = client?.auth.onAuthStateChange(() => {
      ++generation.current; setSnapshot(null); setAccess("loading"); setCopy(null);
      queueMicrotask(() => { if (active) void refresh(); });
    });
    const observe = () => void refresh();
    const visible = () => { if (document.visibilityState === "visible") observe(); };
    window.addEventListener("focus", observe);
    window.addEventListener("online", observe);
    window.addEventListener("offline", observe);
    document.addEventListener("visibilitychange", visible);
    void refresh();
    return () => { active = false; ++fence.current; sub?.data.subscription.unsubscribe(); window.removeEventListener("focus", observe); window.removeEventListener("online", observe); window.removeEventListener("offline", observe); document.removeEventListener("visibilitychange", visible); };
  }, [refresh]);
  const value = (s: keyof typeof d.states) => d.states[s];
  const rows = (items: [string, string | number][]) => <dl className={styles.rows}>{items.map(([label, v]) => <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}</dl>;
  return <main className={styles.page} lang={lang}>
    <header className={styles.header}><a href="/settings/cloud">{d.back}</a><div role="group" aria-label={d.language}>{(["ru", "en"] as const).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}</div></header>
    <h1>{d.title}</h1><p>{d.intro}</p>
    <div className={styles.actions}><button onClick={() => void refresh()}>{d.refresh}</button>{snapshot && <button onClick={async () => { try { await navigator.clipboard.writeText(JSON.stringify({ version, build, ...snapshot }, null, 2)); setCopy("copied"); } catch { setCopy("copyError"); } }}>{d.copy}</button>}<span role="status">{copy ? d[copy] : access === "loading" ? d.loading : ""}</span></div>
    {access !== "authenticated" && access !== "loading" && <section><h2>{access === "guest" ? d.guest : d.authError}</h2><p>{access === "guest" ? d.denied : d.authError}</p><a href="/login">{d.login}</a></section>}
    <div className={styles.grid}>
      <section><h2>{d.identity}</h2>{rows([[d.auth, access === "authenticated" ? d.authenticated : access === "guest" ? d.guest : access === "loading" ? d.loading : d.authError], [d.version, version], [d.build, build ?? d.states.unknown], [d.connection, online === null ? d.states.unknown : online ? d.online : d.offline]])}
        {snapshot && <><h3>{d.fingerprint}</h3><code data-testid="account-fingerprint">{snapshot.fingerprint}</code><p>{d.identityNote}</p>{rows([[d.observed, new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { dateStyle: "medium", timeStyle: "long" }).format(new Date(snapshot.observedAt))]])}</>}
      </section>
      {snapshot && <>
        <section><h2>{d.sources}</h2>{rows((["game", "profile", "character", "coins", "xp", "plan"] as const).map((key) => [d[key], value(snapshot[key])]))}<p>{d.localNote}</p></section>
        <section><h2>{d.economy}</h2>{rows([[d.economyMark, value(snapshot.economyMark)], [d.flag, snapshot.serverEconomyFlag ? d.on : d.off]])}<p>{d.economyNote}</p></section>
        <section><h2>{d.journal}</h2>{rows([[d.cloud, value(snapshot.cloud)], [d.syncMode, value(snapshot.syncMode)], [d.syncRecord, value(snapshot.syncRecord)], [d.initial, snapshot.initialSyncRecorded === null ? d.states.unknown : snapshot.initialSyncRecorded ? d.yes : d.no], [d.outbox, value(snapshot.outbox)], [d.pending, snapshot.pending ?? d.states.unknown], [d.failed, snapshot.failed ?? d.states.unknown], [d.blocked, snapshot.blocked ?? d.states.unknown]])}<p>{d.journalNote}</p></section>
      </>}
    </div>
    <details className={styles.safety}><summary>{d.safety}</summary><p>{d.safetyNote}</p></details>
  </main>;
}
