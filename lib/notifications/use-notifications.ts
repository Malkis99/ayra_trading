"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { notificationRepository as repo, NotificationRepositoryError } from "./repository";
import { PAGE_SIZE, type NotificationError, type NotificationItem } from "./types";

const CHANGED = "ayra:notifications-changed";
export function announceNotificationsChanged() { window.dispatchEvent(new Event(CHANGED)); }
export const errorKind = (e: unknown): NotificationError => e instanceof NotificationRepositoryError ? e.kind : "network";
/** Returning to the tab fires both "focus" and "visibilitychange"; one count request answers both. */
const RETURN_DEDUPE_MS = 2000;

/** Clear previous identity synchronously; late requests must never reveal a previous account's data. */
export function useUnreadCount(userId: string | undefined) {
  const identity = useRef(userId); identity.current = userId;
  const [state, setState] = useState({ userId, count: 0 });
  useEffect(() => {
    if (!userId) return;
    let live = true;
    // a return is answered by a request still running or one that succeeded moments ago; a failed one answers nothing
    let running = 0, answeredAt = -Infinity;
    const refresh = async () => {
      if (document.hidden) return;
      running++;
      try {
        const count = await repo.count(userId);
        answeredAt = Date.now();
        if (live && identity.current === userId) setState({ userId, count });
      } catch { if (live && identity.current === userId) setState({ userId, count: 0 }); }
      finally { running--; }
    };
    // a change announced by the app (read, new item), the network coming back and the timer always ask again;
    // only the paired return events are merged
    const onReturn = () => { if (!running && Date.now() - answeredAt >= RETURN_DEDUPE_MS) void refresh(); };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", onReturn); window.addEventListener(CHANGED, refresh); window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", onReturn);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener("focus", onReturn); window.removeEventListener(CHANGED, refresh); window.removeEventListener("online", refresh); document.removeEventListener("visibilitychange", onReturn); };
  }, [userId]);
  return state.userId === userId ? state.count : 0;
}

export function useNotificationInbox(userId: string | undefined, unread: boolean, type: string) {
  const key = `${userId}:${unread}:${type}`;
  const latest = useRef(key); latest.current = key;
  const sequence = useRef(0);
  const [state, setState] = useState<{ key: string; rows: NotificationItem[]; more: boolean; loading: boolean; error: NotificationError | null }>({ key, rows: [], more: false, loading: true, error: null });
  const [busy, setBusy] = useState(false);
  const loadingPage = useRef(false);
  const current = state.key === key ? state : { key, rows: [], more: false, loading: true, error: null };
  const rowsRef = useRef(current.rows); rowsRef.current = current.rows;
  const load = useCallback(async (append = false) => {
    if (!userId || (append && loadingPage.current)) return;
    loadingPage.current = true;
    const request = ++sequence.current;
    const oldRows = rowsRef.current;
    setState((s) => ({ key, rows: append && s.key === key ? s.rows : [], more: false, loading: true, error: null }));
    try {
      const last = append ? oldRows[oldRows.length - 1] : undefined;
      const rows = await repo.list(userId, unread, type, last);
      if (latest.current === key && sequence.current === request) {
        setState({ key, rows: append ? [...oldRows, ...rows.filter((r) => !oldRows.some((old) => old.id === r.id))] : rows, more: rows.length === PAGE_SIZE, loading: false, error: null });
      }
    } catch (e) {
      if (latest.current === key && sequence.current === request) setState({ key, rows: append ? oldRows : [], more: false, loading: false, error: errorKind(e) });
    } finally { if (sequence.current === request) loadingPage.current = false; }
  }, [userId, unread, type, key]);
  useEffect(() => {
    void load();
    const requests = sequence;
    const refresh = () => { if (!document.hidden) void load(); };
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => { ++requests.current; window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [load]);
  const markRead = async (id?: string) => {
    if (!userId || busy) return;
    setBusy(true);
    try {
      await repo.markRead(userId, id);
      if (latest.current === key) { announceNotificationsChanged(); await load(); }
    } catch (e) {
      if (latest.current === key) setState((s) => ({ ...s, error: errorKind(e) }));
    } finally { setBusy(false); }
  };
  return { ...current, busy, load, markRead };
}
