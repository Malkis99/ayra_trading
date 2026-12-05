import { afterEach, expect, it, vi } from "vitest";
import { AppStorage } from "./index";
import { profileStatisticsStorage } from "./profile-statistics";
afterEach(()=>{AppStorage.setUserId(null);sessionStorage.clear();vi.restoreAllMocks();});
it("retains disclosure context across navigation/reload and isolates owners without changing product records",()=>{
  const before={...localStorage};profileStatisticsStorage.write("guest",true);expect(profileStatisticsStorage.read("guest")).toBe(true);
  AppStorage.setUserId("mock-user-id-view");const signedIn={...localStorage};expect(profileStatisticsStorage.read("account:mock-user-id-view")).toBe(false);
  profileStatisticsStorage.write("guest",false);expect({...localStorage}).toEqual(signedIn);
  AppStorage.setUserId(null);expect(profileStatisticsStorage.read("guest")).toBe(true);profileStatisticsStorage.write("guest",false);expect(profileStatisticsStorage.read("guest")).toBe(false);
  // Only AppStorage's existing session marker may have been set when selecting an account.
  for(const key of Object.keys(before))expect(localStorage.getItem(key)).toBe(before[key]);
});
it("restricted session storage does not throw",()=>{vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw new Error("blocked");});vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("blocked");});expect(profileStatisticsStorage.read("guest")).toBe(false);expect(()=>profileStatisticsStorage.write("guest",true)).not.toThrow();});
