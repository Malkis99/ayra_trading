/**
 * SYNC-06: the read-only device manifest in REAL Chromium, Firefox and WebKit: it reads what is there, creates no database
 * (also where the browser cannot list them), shows damage, and two browser profiles with the same content agree.
 * Pages are blank documents fulfilled by Playwright (no app code runs).
 */
import { buildSync } from "esbuild";
import { test, expect, chromium, firefox, webkit, type Browser, type BrowserType, type Page } from "@playwright/test";

const URL = "http://localhost:3000/__sync-manifest/harness";
test.describe.configure({ timeout: 120_000 });
let bundle = "";
test.beforeAll(() => {
  bundle = buildSync({ entryPoints: ["e2e/helpers/sync-manifest-harness.ts"], bundle: true, write: false, format: "iife", platform: "browser",
    target: "es2019", tsconfig: "tsconfig.json", logLevel: "silent" }).outputFiles[0].text;
});
interface Manifest { id: string; stable: boolean; complete: boolean; sources: Array<[string, string, string, string | null]>; issues: Array<{ code: string }>; absent: string[] }
const call = <T,>(page: Page, method: string, ...args: unknown[]) =>
  page.evaluate(({ m, a }) => (globalThis as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>).SyncManifest[m](...a), { m: method, a: args }) as Promise<T>;

const ENGINES: ReadonlyArray<[string, BrowserType]> = [["chromium", chromium], ["firefox", firefox], ["webkit", webkit]];
for (const [engine, type] of ENGINES) {
  test.describe(`SYNC-06 manifest — ${engine}`, () => {
    let browser: Browser;
    test.beforeAll(async () => { browser = await type.launch(); });
    test.afterAll(async () => { await browser?.close(); });
    /** A separate browser profile = another device. */
    async function device() {
      const context = await browser.newContext();
      await context.route("**/__sync-manifest/**", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>sync manifest</title>" }));
      const page = await context.newPage();
      await page.goto(URL);
      await page.addScriptTag({ content: bundle });
      return page;
    }

    test("reads what is there, shows damage, creates nothing; two devices agree, then differ in one source", async () => {
      const laptop = await device(), phone = await device();
      const before = await call<string[]>(laptop, "fill");
      await call(phone, "fill");
      const m = await call<Manifest>(laptop, "capture");
      expect(m.sources.map((s) => s.slice(0, 3))).toEqual([
        ["ayra_attachments_v1/attachments", "att-1", "ok"], ["ayra_space_fence/records", "academy-progress", "ok"],
        ["ayra_sync_v1/accounts", "e2e", "ok"], ["ayra_sync_v1/entities", '["e2e","5","journal","t1"]', "ok"], ["ayra_sync_v1/outbox", "20000000-0000-4000-8000-000000000001", "ok"],
        ["local", "ayra_demo_v1", "ok"], ["local", "ayra_journal_v1", "corrupt"]]);
      expect(m).toMatchObject({ stable: true, complete: true, issues: [] });
      expect(await call(laptop, "names")).toEqual(before);
      const stamped = ["ayra_sync_v1/accounts", "ayra_sync_v1/entities", "ayra_sync_v1/outbox"]; // these records hold the device's own write time
      const content = (x: Manifest) => x.sources.filter((s) => !stamped.includes(s[0]));
      expect(content(await call<Manifest>(phone, "capture"))).toEqual(content(m));
      await call(phone, "set", '{"xp":2}');
      const other = await call<Manifest>(phone, "capture");
      expect(content(other).filter((s, i) => s[3] !== content(m)[i][3]).map((s) => s[1])).toEqual(["ayra_demo_v1"]);
      await laptop.context().close(); await phone.context().close();
    });

    test("where databases cannot be listed: absent ones are not created, and it is not called complete", async () => {
      const page = await device();
      const before = await call<string[]>(page, "fill");
      const m = await call<Manifest>(page, "capture", false);
      expect(m.issues.map((i) => i.code)).toEqual(["database_listing_unavailable"]);
      expect(m.complete).toBe(false);
      expect(m.sources).toHaveLength(7);
      expect(await call(page, "names")).toEqual(before);
      await page.context().close();
    });

    test("an old image kept as a Blob is either read or named as unreadable; a guest sees nothing of the account", async () => {
      const page = await device();
      await call(page, "fill");
      if (await call<boolean>(page, "oldBlob")) {
        const old = (await call<Manifest>(page, "capture")).sources.find((s) => s[1] === "att-old");
        expect(["ok", "unreadable"]).toContain(old?.[2]);
        expect(old![3] === null).toBe(old![2] === "unreadable");
      }
      await call(page, "signOut");
      expect((await call<Manifest>(page, "capture")).sources.map((s) => s.slice(0, 3))).toEqual([["ayra_space_fence/records", "academy-progress", "ok"]]);
      await page.context().close();
    });
  });
}
