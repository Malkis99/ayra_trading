"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlarmClock } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { dayKeyInZone, weekdayOfKey } from "@/lib/day-key";
import { formatString } from "@/lib/i18n";
import { clockOf } from "@/lib/market/sessions";
import { displayTimeZone } from "@/lib/time-zone";
import { chime } from "@/lib/companion/chime";
import { tick, type Ring } from "@/lib/companion/desk";
import { companionMessages } from "@/lib/companion/messages";
import type { CompanionStore } from "@/lib/companion/use-companion";
import { windowMessages } from "@/lib/companion/window-messages";
import { ChipButton } from "./parts";
import { accentStyle } from "./CompanionPanel";
import styles from "./companion.module.css";

const RING_MS = 60_000, AGAIN_MS = 5 * 60_000;
const minuteOf = (at: number, zone: string) => { const [h, m] = clockOf(at, zone).split(":").map(Number); return h * 60 + m; };

/** Alarms and the timer: rings on time on any page, once even with several tabs open. */
export function AlarmBell({ store, onDone }: { store: CompanionStore; onDone: () => void }) {
  const { lang, showToast } = useApp();
  const { gameState } = useGame();
  const { desk, updateDesk } = store, w = windowMessages(lang);
  const zone = displayTimeZone(gameState.profile?.timezone);
  const [ringing, setRinging] = useState<{ title: string; label: string } | null>(null);
  const waits = desk.timer !== null || desk.snooze !== null || desk.alarms.some((a) => a.on);
  const latest = useRef({ w, showToast, updateDesk, desk, onDone });
  latest.current = { w, showToast, updateDesk, desk, onDone };
  /** With a full memory nothing is marked as rung; then this page remembers it. */
  const heard = useRef(new Set<string>());

  useEffect(() => {
    if (!waits) return;
    const check = () => {
      const l = latest.current, now = Date.now(), day = dayKeyInZone(new Date(now), zone);
      const f = { now, day, minute: minuteOf(now, zone), weekday: weekdayOfKey(day), madeDay: (at: number) => ({ day: dayKeyInZone(new Date(at), zone), minute: minuteOf(at, zone) }) };
      const seen = tick(l.desk, f);
      if (!seen.rings.length && !seen.timer) return;
      // counted again over what is saved now: the first tab takes the ring, the others find nothing
      let mine: { rings: Ring[]; timer: typeof seen.timer } = { rings: [], timer: null };
      if (!l.updateDesk((d) => { const out = tick(d, f); mine = out; return out.desk; })) mine = seen;
      const fresh = (key: string) => !heard.current.has(key) && !!heard.current.add(key);
      for (const r of mine.rings) {
        if (!fresh(`${day}|${r.key}|${r.key === "snooze" ? l.desk.snooze?.at ?? now : r.at}`)) continue;
        if (r.late) l.showToast(formatString(l.w.alarm.late, { at: r.at, label: r.label }).trim());
        else setRinging({ title: r.at ? `${l.w.alarm.ring}, ${r.at}` : l.w.alarm.ring, label: r.label });
      }
      if (mine.timer && fresh(`timer|${mine.timer.end}`)) {
        const text = formatString(mine.timer.kind === "focus" ? l.w.focus.doneFocus : l.w.focus.doneTimer, { n: Math.round(mine.timer.total / 60_000) });
        l.onDone();
        if (now - mine.timer.end > 180_000) l.showToast(text);
        else setRinging({ title: l.w.focus[mine.timer.kind], label: text });
      }
    };
    check();
    const timer = setInterval(check, 1000);
    return () => clearInterval(timer);
  }, [waits, zone]);

  useEffect(() => {
    if (!ringing) return;
    chime();
    const bell = setInterval(chime, 2200), end = setTimeout(() => clearInterval(bell), RING_MS);
    return () => { clearInterval(bell); clearTimeout(end); };
  }, [ringing]);
  if (!ringing) return null;
  const again = () => { if (!updateDesk((d) => ({ ...d, snooze: { at: Date.now() + AGAIN_MS, label: ringing.label } }))) showToast(companionMessages(lang).look.failed); setRinging(null); };
  return (
    <div className={cn(styles.frame, styles.top, "!z-[110] !items-start justify-center")} data-companion>
      <div role="alertdialog" aria-label={ringing.title} data-testid="companion-ringing" style={accentStyle(store.settings.win.accent)} className={cn(styles.island, styles.open, "w-[340px] max-w-full gap-3 p-4")}>
        <span aria-hidden="true" className={styles.ear} />
        <p className="flex items-start gap-3"><AlarmClock size={22} className="mt-0.5 shrink-0 text-vi" aria-hidden="true" /><span className="min-w-0"><b className="block text-base">{ringing.title}</b><span className="break-words">{ringing.label}</span></span></p>
        <div className="flex gap-2"><ChipButton strong autoFocus onClick={() => setRinging(null)} className="flex-1">{w.alarm.stop}</ChipButton><ChipButton onClick={again} className="flex-1">{w.alarm.snooze}</ChipButton></div>
        <span aria-hidden="true" className={styles.ear} />
      </div>
    </div>
  );
}
