"use client";

import React, { useState } from "react";
import { Segmented, Toggle } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import {
  ACCENT_IDS, ACCENTS, CLOSED, COMPANION_LIVELY, COMPANION_MANNERS, COMPANION_OFTEN, DEFAULT_WINDOW, EDGES, PAGES, RINGS, STEPS, type Closed, type CompanionLively, type CompanionManner, type CompanionOften, type CompanionSettings, type CompanionWindow, type Edge, type Page, type Ring, type Step,
} from "@/lib/companion/model";
import { EMPTY_DESK } from "@/lib/companion/desk";
import { moreMessages } from "@/lib/companion/more-messages";
import { setMute } from "@/lib/companion/nudges";
import { speak } from "@/lib/companion/speech";
import { CompanionLook } from "./CompanionLook";
import { CompanionSyncLine } from "./CompanionSwitch";
import { block, ChipButton, Head, Pick, ring, type PageProps } from "./parts";
import { OPEN_KEYS, SETTING_TABS, type SettingTab } from "./ui-event";
import { reducedMotion } from "./screen";

const NAMES = { look: "pet", settings: "talk", window: "window", data: "data" } as const satisfies Record<SettingTab, string>;

/** Everything about the companion and its window, saved at once with every press. */
export function SettingsPages(props: PageProps & { tab: SettingTab }) {
  const { t, w, store, facts, go, tab } = props;
  const { lang, showToast } = useApp();
  const s = t.settings, n = w.settings, { settings, state, update, updateState, updateWindow, updateDesk } = store, win = settings.win;
  const [sure, setSure] = useState(false), [sureOff, setSureOff] = useState(false), off = moreMessages(lang).off;
  const check = (ok: boolean) => { if (!ok) showToast(t.look.failed); return ok; };
  const save = (patch: Partial<CompanionSettings>) => check(update(patch));
  const put = (patch: Partial<CompanionWindow>) => check(updateWindow(patch));
  const hide = (id: Page | Ring) => put({ hide: win.hide.includes(id) ? win.hide.filter((x) => x !== id) : [...win.hide, id] });
  return (
    <div className="space-y-3">
      <div role="group" aria-label={w.pages.settings} className="flex flex-wrap gap-1.5">{SETTING_TABS.map((id) => <Pick key={id} on={tab === id} onClick={() => go(id)} data-section={id}>{n.sections[NAMES[id]]}</Pick>)}</div>
      {tab === "look" && (
        <>
          <div className={cn(block, "space-y-3")}>
            <Toggle label={n.walk} description={settings.walk && reducedMotion() ? n.walkOff : n.walkHint} checked={settings.walk} onChange={(walk) => save({ walk })} />
            {settings.walk && <Segmented<CompanionLively> label={n.lively} value={settings.lively} onChange={(lively) => save({ lively })} options={COMPANION_LIVELY.map((value) => ({ value, label: w.lively[value], tone: "neutral" }))} />}
            {settings.spot && <ChipButton onClick={() => save({ spot: null })}>{n.spot}</ChipButton>}
          </div>
          <CompanionLook />
        </>
      )}
      {tab === "settings" && (
        <div className={cn(block, "space-y-4")} data-testid="companion-settings">
          <Segmented<CompanionManner> label={s.manner} value={settings.manner} onChange={(manner) => save({ manner })} options={COMPANION_MANNERS.map((value) => ({ value, label: t.manners[value], tone: "neutral" }))} />
          <Toggle label={s.talks} description={s.talksHint} checked={settings.talks} onChange={(talks) => save({ talks })} />
          {settings.talks && <Segmented<CompanionOften> label={s.often} value={settings.often} onChange={(often) => save({ often })} options={COMPANION_OFTEN.map((value) => ({ value, label: t.often[value], tone: "neutral" }))} />}
          <Toggle label={n.chat} description={n.chatHint} checked={settings.chat} onChange={(chat) => save({ chat })} />
          <Toggle label={s.quiet} description={s.quietHint} checked={state.mute === facts.day} onChange={(on) => check(updateState((x) => setMute(x, facts.day, on)))} />
          <Toggle label={s.aloud} description={s.aloudHint} checked={settings.aloud} onChange={(aloud) => { if (save({ aloud }) && aloud) speak(t.cheer[0], lang); }} />
        </div>
      )}
      {tab === "window" && (
        <div className="space-y-3" data-testid="companion-window">
          <div className={cn(block, "space-y-3")}>
            <Segmented<Edge> label={n.edge} value={win.edge} onChange={(edge) => put({ edge })} options={EDGES.map((value) => ({ value, label: w.edges[value], tone: "neutral" }))} />
            <label className="block max-md:hidden"><span className="mb-1 block text-xs font-semibold">{n.along}</span><input type="range" min={0} max={100} value={Math.round(win.along * 100)} onChange={(e) => put({ along: Number(e.target.value) / 100 })} className={cn("h-11 w-full accent-[rgb(var(--c-vi))] md:h-6", ring)} /></label>
            <p className="text-xs text-mu md:hidden">{n.phone}</p>
            <div className="max-md:hidden"><Toggle label={n.pin} checked={win.pin} onChange={(pin) => put({ pin })} /></div>
          </div>
          <div className={cn(block, "space-y-3")}>
            <div role="group" aria-label={n.accent}><p className="mb-1.5 text-xs font-semibold" aria-hidden="true">{n.accent}</p><div className="flex gap-2.5">{ACCENT_IDS.map((id) => <button key={id} type="button" aria-label={w.accents[id]} title={w.accents[id]} aria-pressed={win.accent === id} onClick={() => put({ accent: id })} data-accent={id} style={{ background: `rgb(${ACCENTS[id][0]})` }} className={cn("h-11 w-11 rounded-full border-[3px] md:h-9 md:w-9", ring, win.accent === id ? "border-tx" : "border-transparent")} />)}</div></div>
            <Segmented<Step> label={n.width} value={win.width} onChange={(width) => put({ width })} options={STEPS.map((value) => ({ value, label: w.steps[value], tone: "neutral" }))} />
            <div className="max-md:hidden"><Segmented<Step> label={n.height} value={win.height} onChange={(height) => put({ height })} options={STEPS.map((value) => ({ value, label: w.steps[value], tone: "neutral" }))} /></div>
            <p className="text-xs text-mu">{n.heightHint}</p>
            <Segmented<Step> label={n.text} value={win.text} onChange={(text) => put({ text })} options={STEPS.map((value) => ({ value, label: w.steps[value], tone: "neutral" }))} />
            <Toggle label={n.glass} checked={win.glass} onChange={(glass) => put({ glass })} />
          </div>
          <div className={cn(block, "space-y-3")}>
            <Segmented<Closed> label={n.closed} value={win.closed} onChange={(closed) => put({ closed })} options={CLOSED.map((value) => ({ value, label: w.closed[value], tone: "neutral" }))} />
            <div role="group" aria-label={n.pages}><Head>{n.pages}</Head><div className="mt-1 flex flex-wrap gap-1.5">{PAGES.map((id) => <Pick key={id} on={!win.hide.includes(id)} onClick={() => hide(id)} className={win.hide.includes(id) ? "bg-s2 text-mu" : ""}>{w.pages[id]}</Pick>)}</div></div>
            <div role="group" aria-label={n.rings}><Head>{n.rings}</Head><div className="mt-1 flex flex-wrap gap-1.5">{RINGS.map((id) => <Pick key={id} on={!win.hide.includes(id)} onClick={() => hide(id)} className={win.hide.includes(id) ? "bg-s2 text-mu" : ""}>{w.rings[id]}</Pick>)}</div></div>
          </div>
          <p className="flex items-center justify-between gap-3 px-1 text-xs text-mu max-md:hidden">{n.keys}<kbd className="rounded-sm bg-s2 px-2 py-1 font-sans font-semibold text-tx">{OPEN_KEYS}</kbd></p>
          <ChipButton onClick={() => put(DEFAULT_WINDOW)}>{n.reset}</ChipButton>
        </div>
      )}
      {tab === "data" && (
        <div className={cn(block, "space-y-3")}>
          <CompanionSyncLine />
          <p>{n.stored}</p>
          <ChipButton onClick={() => { if (!sure) return setSure(true); setSure(false); if (check(updateDesk(() => EMPTY_DESK))) showToast(n.wiped); }} className={sure ? "text-danger" : ""}>{sure ? n.wipeSure : n.wipe}</ChipButton>
        </div>
      )}
      <div className={cn(block, "space-y-2")} data-testid="companion-off">
        <ChipButton onClick={() => { if (settings.on) { if (!sureOff) return setSureOff(true); setSureOff(false); if (save({ on: false })) { showToast(off.done); props.leave(); } } else if (save({ on: true })) showToast(off.back); }} className={sureOff ? "text-danger" : ""}>{settings.on ? (sureOff ? off.sure : off.button) : off.wake}</ChipButton>
        <p className="text-xs text-mu">{off.hint}</p>
      </div>
    </div>
  );
}
