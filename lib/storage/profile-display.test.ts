import { afterEach, expect, it, vi } from "vitest";
import { AppStorage } from "./index";
import { DEFAULT_PROFILE_DISPLAY, parseProfileDisplay, profileDisplayStorage, PROFILE_DISPLAY_KEY } from "./profile-display";

afterEach(()=>{AppStorage.setUserId(null);localStorage.clear();vi.restoreAllMocks();vi.unstubAllGlobals();});
it("defaults every section on, validates legacy/corrupt/future preferences and never writes on read",()=>{
  const write=vi.spyOn(Storage.prototype,"setItem");
  for(const raw of [null,"bad","{}",'{"version":2,"plan":false}'])expect(parseProfileDisplay(raw)).toEqual(DEFAULT_PROFILE_DISPLAY);
  expect(parseProfileDisplay('{"version":1,"plan":false,"trading":0}')).toEqual({plan:false,trading:true,progress:true});
  profileDisplayStorage.read("guest");expect(write).not.toHaveBeenCalled();
});
it("persists A → Guest → B → A separately, including reset, and rejects stale-owner writes",()=>{
  const A="mock-user-id-display-a",B="mock-user-id-display-b";
  AppStorage.setUserId(A);expect(profileDisplayStorage.write(`account:${A}`,{plan:false,trading:true,progress:false})).toBe(true);
  AppStorage.setUserId(null);expect(profileDisplayStorage.write(`account:${A}`,DEFAULT_PROFILE_DISPLAY)).toBe(false);
  expect(parseProfileDisplay(profileDisplayStorage.read("guest"))).toEqual(DEFAULT_PROFILE_DISPLAY);
  profileDisplayStorage.write("guest",{plan:true,trading:false,progress:true});
  AppStorage.setUserId(B);expect(parseProfileDisplay(profileDisplayStorage.read(`account:${B}`))).toEqual(DEFAULT_PROFILE_DISPLAY);
  profileDisplayStorage.write(`account:${B}`,{plan:false,trading:false,progress:true});
  AppStorage.setUserId(A);expect(parseProfileDisplay(profileDisplayStorage.read(`account:${A}`))).toEqual({plan:false,trading:true,progress:false});
  expect(profileDisplayStorage.write(`account:${A}`,DEFAULT_PROFILE_DISPLAY)).toBe(true);
  AppStorage.setUserId(null);expect(parseProfileDisplay(AppStorage.getItem(PROFILE_DISPLAY_KEY))).toEqual({plan:true,trading:false,progress:true});
});
it("reports failed persistence rather than claiming a save, and handles SSR",()=>{
  vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("quota");});vi.spyOn(console,"error").mockImplementation(()=>{});
  expect(profileDisplayStorage.write("guest",{plan:false,trading:true,progress:true})).toBe(false);
  vi.stubGlobal("window",undefined);expect(profileDisplayStorage.read("guest")).toBeNull();expect(profileDisplayStorage.write("guest",DEFAULT_PROFILE_DISPLAY)).toBe(false);
});
