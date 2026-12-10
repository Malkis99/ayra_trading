import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { installSocialDriver } from "./helpers/social-driver";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

const KEY = "ayra_social_v1";
const record = (profileId = "local", n = 0) => JSON.stringify({ schemaVersion: 1, follows: Array.from({ length: n }, (_, i) => ({ followerId: `person-${i}`, followeeId: profileId, createdAt: "2026-01-01T00:00:00Z" })), likes: [] });
type Driver = { follow(from: string, to: string): Promise<{ ok: boolean }>; like(from: string, to: string): Promise<{ ok: boolean }> };

for (const lang of ["ru", "en"] as const) for (const [width, height] of [[360,844],[390,844],[768,900],[1024,900],[1440,900],[390,520]]) {
  test(`Social integrity ${lang} ${width}x${height}: provenance, unknown/zero/error/unavailable and stable layout`, async ({ page }) => {
    const s = (lang === "ru" ? ru : en).profile.social;
    await page.setViewportSize({ width, height }); await page.emulateMedia({ reducedMotion: "reduce" }); await seedJournalV2(page, lang);
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message)); page.on("crash", () => errors.push("crash"));
    await page.goto("/profile"); const social = page.getByTestId("social-stats");
    await expect(social).toHaveAttribute("data-state", "unknown");
    for (const name of ["followers", "following", "likes"]) await expect(page.getByTestId(`social-${name}`)).toHaveText("—");
    const saved = await page.evaluate(() => ({ game: localStorage.getItem("ayra_demo_v1"), journal: localStorage.getItem("ayra_journal_v1") }));
    const heights: number[] = [];
    for (const [state, raw, expected] of [["known",record(),"0"],["known",record("local",4),"4"],["error","{","—"],["unknown",'{"schemaVersion":99}',"—"],["unknown",null,"—"]] as const) {
      await page.evaluate(({ key, raw }) => { if (raw === null) localStorage.removeItem(key); else localStorage.setItem(key,raw); window.dispatchEvent(new StorageEvent("storage", { key, newValue: "stale-event-value" })); }, { key: KEY, raw });
      await expect(social).toHaveAttribute("data-state",state); await expect(page.getByTestId("social-followers")).toHaveText(expected);
      if (state === "known") await expect(page.getByTestId("social-source")).toHaveText(s.deviceOnly);
      heights.push((await social.boundingBox())!.height);
      expect(await social.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const y = await Promise.all(["followers","following","likes"].map(id => page.getByTestId(`social-${id}`).evaluate(el => el.getBoundingClientRect().y)));
      expect(Math.max(...y) - Math.min(...y)).toBeLessThan(1);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
    await page.evaluate(key => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function(name) { if (name === key) throw new DOMException("blocked", "SecurityError"); return get.call(this,name); }; window.dispatchEvent(new Event("focus")); },KEY);
    await expect(social).toHaveAttribute("data-state","unavailable"); await expect(page.getByTestId("social-followers")).toHaveText("—");
    const button = social.getByRole("button", { name: new RegExp(s.followers) }); await button.focus(); await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog"); await expect(dialog).toContainText(s.noServer); await expect(dialog.getByRole("list")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: s.retry })).toBeVisible(); await page.keyboard.press("Escape"); await expect(button).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => ({ game: localStorage.getItem("ayra_demo_v1"), journal: localStorage.getItem("ayra_journal_v1") }))).toEqual(saved);
    expect(errors).toEqual([]);
  });
}

test("two actual browser tabs: concurrent repository changes, native storage events, corruption and delayed notifications", async ({ page, context }) => {
  await seedJournalV2(page,"en"); await page.goto("/profile"); await expect(page.getByTestId("social-stats")).toHaveAttribute("data-state","unknown");
  const other = await context.newPage(); await other.goto("/profile"); await expect(other.getByTestId("social-stats")).toHaveAttribute("data-state","unknown");
  await installSocialDriver(page); await installSocialDriver(other);
  const [a,b,c] = await Promise.all([
    page.evaluate(() => (window as unknown as { __socialDriver: Driver }).__socialDriver.follow("one","local")),
    other.evaluate(() => (window as unknown as { __socialDriver: Driver }).__socialDriver.follow("two","local")),
    other.evaluate(() => (window as unknown as { __socialDriver: Driver }).__socialDriver.like("one","local")),
  ]);
  expect([a,b,c].every(result => result.ok)).toBe(true);
  for (const p of [page,other]) { await expect(p.getByTestId("social-followers")).toHaveText("2"); await expect(p.getByTestId("social-likes")).toHaveText("1"); }
  await other.evaluate(key => localStorage.setItem(key,"{"),KEY); await expect(page.getByTestId("social-stats")).toHaveAttribute("data-state","error");
  await other.evaluate(({key,raw}) => localStorage.setItem(key,raw),{key:KEY,raw:record("local",3)}); await expect(page.getByTestId("social-followers")).toHaveText("3");
  await page.evaluate(key => window.dispatchEvent(new StorageEvent("storage",{key,newValue:null})),KEY); await expect(page.getByTestId("social-followers")).toHaveText("3");
  await page.reload(); await expect(page.getByTestId("social-followers")).toHaveText("3");
  await context.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await expect(page.getByTestId("social-followers")).toHaveText("3");
  await context.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event("online"))); await expect(page.getByTestId("social-stats")).toHaveAttribute("data-state","known");
  const device = await context.browser()!.newContext({baseURL:new URL(page.url()).origin}); try { const independent = await device.newPage(); await seedJournalV2(independent,"en"); await independent.goto("/profile"); await expect(independent.getByTestId("social-stats")).toHaveAttribute("data-state","unknown"); await expect(independent.getByTestId("social-followers")).toHaveText("—"); } finally { await device.close(); }
});

test("live mock Auth Guest → Account A → Account B → Guest keeps social records and dialogs isolated", async ({ page }) => {
  const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
  await seedJournalV2(page,"ru"); await page.addInitScript(() => { (window as unknown as {__AYRA_E2E_AUTH_MOCK__:boolean}).__AYRA_E2E_AUTH_MOCK__=true; });
  await page.goto("/profile"); await expect(page.getByTestId("social-stats")).toHaveAttribute("data-state","unknown");
  await page.evaluate(({A,B,a,b,g}) => {
    const game=localStorage.getItem("ayra_demo_v1")!;for(const id of [A,B])localStorage.setItem(`ayra:${id}:ayra_demo_v1`,game);
    localStorage.setItem(`ayra:${A}:${"ayra_social_v1"}`,a);localStorage.setItem(`ayra:${B}:${"ayra_social_v1"}`,b);localStorage.setItem("ayra_social_v1",g);
    window.dispatchEvent(new StorageEvent("storage",{key:"ayra_social_v1"}));
  },{A,B,a:record(A,2),b:record(B,3),g:record("local",1)});
  await expect(page.getByTestId("social-followers")).toHaveText("1");
  for(const [id,count] of [[A,"2"],[B,"3"],[null,"1"],[A,"2"]]as const){
    await page.getByTestId("social-stats").getByRole("button",{name:/Подписчики/}).click();
    await page.evaluate(id=>{
      if(id){const profile={id,nickname:"SocialTrader",locale:"ru",timezone:"UTC",age_group:null,minor_mode:false,consent_at:null,consent_version:null,created_at:"",updated_at:""};localStorage.setItem("ayra_mock_auth_v1",JSON.stringify({user:{id,email:`${id}@example.com`,created_at:"2026-01-01T00:00:00Z"},profile}));}
      else localStorage.removeItem("ayra_mock_auth_v1");
      window.dispatchEvent(new StorageEvent("storage",{key:"ayra_auth_event",newValue:JSON.stringify({type:id?"AUTH_CLAIMED":"AUTH_SIGNED_OUT",tabId:"social-test-external-tab",timestamp:Date.now()})}));
    },id);
    await expect(page.getByTestId("social-followers")).toHaveText(count); await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

