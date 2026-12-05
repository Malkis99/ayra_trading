import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProfileDisplaySettings } from "./ProfileDisplaySettings";
import { useProfileDisplay } from "./use-profile-display";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { DEFAULT_PROFILE_DISPLAY, PROFILE_DISPLAY_KEY, profileDisplayStorage } from "@/lib/storage/profile-display";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
const mock=vi.hoisted(()=>({lang:"ru"}));
vi.mock("@/lib/context",()=>({useApp:()=>({dict:mock.lang==="ru"?ru:en,showToast:vi.fn()})}));
afterEach(()=>{cleanup();AppStorage.setUserId(null);localStorage.clear();mock.lang="ru";});
function Probe(){const {display}=useProfileDisplay();return <output>{JSON.stringify(display)}</output>;}
it.each(["ru","en"])("%s: independent visibility, reload, reset and stable external-store snapshots",lang=>{
  mock.lang=lang;const t=(lang==="ru"?ru:en).profile.display;const view=render(<><ProfileDisplaySettings/><Probe/></>);
  expect(screen.getAllByRole("checkbox").every(el=>(el as HTMLInputElement).checked)).toBe(true);
  fireEvent.click(screen.getByRole("checkbox",{name:t.plan}));expect(screen.getByRole("status").textContent).toContain('"plan":false');
  view.unmount();render(<><ProfileDisplaySettings/><Probe/></>);expect((screen.getByRole("checkbox",{name:t.plan}) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole("button",{name:t.reset}));expect(screen.getByRole("status").textContent).toBe(JSON.stringify(DEFAULT_PROFILE_DISPLAY));
});
it("live owner switches and another tab's storage event never retain another owner's display",()=>{
  render(<><ProfileDisplaySettings/><Probe/></>);fireEvent.click(screen.getByRole("checkbox",{name:ru.profile.display.plan}));
  const previous=AppStorage.getActiveSpaceId();act(()=>{AppStorage.setUserId("mock-user-id-display");spaceTabChannel.notifyLocal(previous,AppStorage.getActiveSpaceId());});
  expect(screen.getByRole("status").textContent).toBe(JSON.stringify(DEFAULT_PROFILE_DISPLAY));
  act(()=>{AppStorage.setItem(PROFILE_DISPLAY_KEY,JSON.stringify({version:1,plan:true,trading:false,progress:true}));window.dispatchEvent(new StorageEvent("storage"));});
  expect(screen.getByRole("status").textContent).toContain('"trading":false');
  act(()=>{const prev=AppStorage.getActiveSpaceId();AppStorage.setUserId(null);spaceTabChannel.notifyLocal(prev,"guest");});expect(screen.getByRole("status").textContent).toContain('"plan":false');
  act(()=>{profileDisplayStorage.write("guest",DEFAULT_PROFILE_DISPLAY);});expect(screen.getByRole("status").textContent).toBe(JSON.stringify(DEFAULT_PROFILE_DISPLAY));
});
