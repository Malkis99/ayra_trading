/**
 * SYNC-04: the local sync store against the REAL IndexedDB of Chromium, Firefox and WebKit (not fake-indexeddb):
 * atomic commit + durability across reload and browser restart, tab closed mid-write, two tabs racing on seqs /
 * operationIds / claims / the cursor, crash recovery with the same operationId/hash/wire, versionchange and a blocked
 * upgrade, and (Chromium only — the other engines expose no quota control) a real QuotaExceededError.
 *
 * The page is a blank document on http://localhost:3000/__sync-idb/… fulfilled by Playwright routing (a secure context,
 * so Web Crypto works; no app code runs in it). The production lib/sync/local code is bundled with esbuild into the page.
 */
import { buildSync } from "esbuild";
import { test, expect, chromium, firefox, webkit, type Browser, type BrowserContext, type BrowserType, type Page } from "@playwright/test";

const URL = "http://localhost:3000/__sync-idb/harness";
// WebKit commits each strict-durability readwrite transaction slowly on some hosts (≈0.5 s on Windows locally)
test.describe.configure({ timeout: 120_000 });
let bundle = "";
test.beforeAll(() => {
  bundle = buildSync({ entryPoints: ["e2e/helpers/sync-local-harness.ts"], bundle: true, write: false, format: "iife", platform: "browser",
    target: "es2019", tsconfig: "tsconfig.json", logLevel: "silent" }).outputFiles[0].text;
});

type Call = (page: Page, method: string, ...args: unknown[]) => Promise<unknown>;
const call: Call = (page, method, ...args) => page.evaluate(({ m, a }) => (globalThis as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>).SyncHarness[m](...a), { m: method, a: args });
async function route(context: BrowserContext) {
  await context.route("**/__sync-idb/**", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>sync idb</title>" }));
}
async function harnessPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto(URL);
  await page.addScriptTag({ content: bundle });
  return page;
}
interface View { commands: Array<{ op: string; seq: number; state: string; attempts: number; hash: string; wire: string }>; corrupt: number; nextSeq: number | null; cursor: string | null; overlays: Array<{ entity: string; op: string; seq: number }>; error?: string }
const view = async (page: Page) => (await call(page, "view")) as View;
/** Atomicity oracle: every command has its entity overlay (same op, same seq), seqs are 1..k, nextSeq = k + 1. */
function expectWhole(v: View) {
  expect(v.error).toBeUndefined();
  const seqs = v.commands.map((c) => c.seq).sort((a, b) => a - b);
  expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));
  expect(v.nextSeq).toBe(seqs.length + 1);
  const overlay = new Map(v.overlays.map((o) => [o.op, o.seq]));
  for (const c of v.commands) expect(overlay.get(c.op)).toBe(c.seq);
  expect(v.overlays).toHaveLength(v.commands.length);
}

const ENGINES: ReadonlyArray<[string, BrowserType]> = [["chromium", chromium], ["firefox", firefox], ["webkit", webkit]];
for (const [engine, type] of ENGINES) {
  test.describe(`SYNC-04 real IndexedDB — ${engine}`, () => {
    let browser: Browser;
    test.beforeAll(async () => { browser = await type.launch(); });
    test.afterAll(async () => { await browser?.close(); });
    const fresh = async () => { const context = await browser.newContext(); await route(context); return context; };

    test("atomic commit survives reload; an aborted transaction leaves nothing", async () => {
      const context = await fresh();
      const page = await harnessPage(context);
      expect(await call(page, "open")).toBe("ok");
      expect(await call(page, "commitMany", 1, 5)).toEqual(Array(5).fill("ok"));
      await call(page, "corruptEntity", 6);
      expect(await call(page, "commit", 6)).toBe("corrupt"); // the outbox add of this transaction is rolled back
      await page.reload(); await page.addScriptTag({ content: bundle });
      expect(await call(page, "open")).toBe("ok");
      const v = await view(page);
      expect(v.commands.map((c) => c.state)).toEqual(Array(5).fill("pending"));
      expectWhole(v);
      await context.close();
    });

    test("a tab closed in the middle of 40 writes leaves only whole transactions", async () => {
      const context = await fresh();
      const writer = await harnessPage(context);
      expect(await call(writer, "open")).toBe("ok");
      expect(await call(writer, "fire", 100, 40)).toBe("ok");
      await writer.close({ runBeforeUnload: false });
      const reader = await harnessPage(context);
      expect(await call(reader, "open")).toBe("ok");
      const v = await view(reader);
      expectWhole(v);
      expect(v.commands.length).toBeGreaterThanOrEqual(1);
      test.info().annotations.push({ type: "committed-before-close", description: `${v.commands.length}/40` });
      await context.close();
    });

    test("two tabs race: unique seqs, one winner per operationId, one claim per command, no cursor regression; recovery retries the same command", async () => {
      const context = await fresh();
      const [p1, p2] = [await harnessPage(context), await harnessPage(context)];
      expect(await call(p1, "open")).toBe("ok"); expect(await call(p2, "open")).toBe("ok");
      const [r1, r2] = await Promise.all([call(p1, "commitMany", 1, 15), call(p2, "commitMany", 101, 15)]);
      expect([...(r1 as string[]), ...(r2 as string[])]).toEqual(Array(30).fill("ok"));
      expect(((await Promise.all([call(p1, "commit", 500), call(p2, "commit", 500)])) as string[]).sort()).toEqual(["duplicate", "ok"]);
      const before = await view(p1);
      expectWhole(before); expect(before.commands).toHaveLength(31);
      const claims = ((await Promise.all([call(p1, "claimMany", 20), call(p2, "claimMany", 20)])) as string[][]).flat();
      expect(claims.filter((c) => c.startsWith("error"))).toEqual([]);
      expect(new Set(claims).size).toBe(claims.length); expect(claims).toHaveLength(31);
      expect(((await Promise.all([call(p1, "applyPage", 0, 3, [1, 2, 3]), call(p2, "applyPage", 0, 3, [1, 2, 3])])) as string[]).sort()).toEqual(["3", "cursor_mismatch"]);
      expect((await view(p2)).cursor).toBe("3");
      expect(await call(p2, "recover")).toBe(31);
      const again = ((await Promise.all([call(p1, "claimMany", 20), call(p2, "claimMany", 20)])) as string[][]).flat();
      expect(new Set(again)).toEqual(new Set(claims));
      const after = await view(p1);
      for (const c of after.commands) {
        const b = before.commands.find((x) => x.op === c.op)!;
        expect([c.state, c.attempts, c.hash, c.wire]).toEqual(["sending", 2, b.hash, b.wire]);
      }
      await context.close();
    });

    test("versionchange closes old connections; a blocked upgrade fails within its bound and never completes later", async () => {
      const context = await fresh();
      const [p1, p2] = [await harnessPage(context), await harnessPage(context)];
      expect(await call(p1, "open")).toBe("ok");
      expect(await call(p1, "commit", 1)).toBe("ok");
      await call(p1, "holdForeign");
      expect(await call(p2, "open", { v2: true, timeoutMs: 800 })).toBe("blocked");
      await call(p1, "releaseForeign");
      await p2.waitForTimeout(300);
      expect(await call(p2, "dbVersion")).toBe(2); // the late, unblocked upgrade (to 3) was aborted: still the current version
      expect(await call(p1, "open")).toBe("ok");
      expect(await call(p2, "open", { v2: true })).toBe("ok"); // p1's connection closes itself on versionchange
      expect((await view(p2)).commands.map((c) => c.seq)).toEqual([1]);
      expect((await view(p1)).error).toBe("schema_newer"); // the old code refuses the newer schema, changes nothing
      await context.close();
    });

    test("browser restart: committed commands survive; an interrupted delivery is recovered as unknown and retried", async () => {
      const dir = test.info().outputPath(`profile-${engine}`);
      let context = await type.launchPersistentContext(dir);
      await route(context);
      let page = await harnessPage(context);
      expect(await call(page, "open")).toBe("ok");
      expect(await call(page, "commitMany", 1, 3)).toEqual(["ok", "ok", "ok"]);
      expect(await call(page, "claimMany", 1)).toHaveLength(1);
      const before = await view(page);
      await context.close();
      context = await type.launchPersistentContext(dir);
      await route(context);
      page = await harnessPage(context);
      expect(await call(page, "open")).toBe("ok");
      const v = await view(page);
      expectWhole(v);
      expect(v.commands.map((c) => c.state)).toEqual(["sending", "pending", "pending"]);
      expect(await call(page, "recover")).toBe(1);
      expect(await call(page, "claimMany", 1)).toEqual([before.commands[0].op]);
      expect((await view(page)).commands[0]).toMatchObject({ attempts: 2, hash: before.commands[0].hash, wire: before.commands[0].wire });
      await context.close();
    });

    test("review: a wrong but well-formed requestHash is never claimed; deletion with a damaged account row is atomic and final", async () => {
      const context = await fresh();
      const page = await harnessPage(context);
      expect(await call(page, "open")).toBe("ok");
      expect(await call(page, "commitMany", 1, 2)).toEqual(["ok", "ok"]);
      await call(page, "tamperHash", 1);
      expect(await call(page, "claimReason")).toBe("corrupt"); // SHA-256 by the browser's Web Crypto
      expect(await call(page, "quarantineCorrupt")).toBe(1);
      expect(await call(page, "claimReason")).toBe("20000000-0000-4000-8000-000000000002");
      expect(await call(page, "deleteWithDamagedRow")).toEqual({ deleted: true, quarantined: ["outbox", "accounts"], rebind: "deleted" }); // insertion order
      await page.reload(); await page.addScriptTag({ content: bundle });
      expect(await call(page, "open")).toBe("deleted"); // the mark survives a reload
      await context.close();
    });

    test("final review: an operationId stays reserved through quarantine, a second tab and reload", async () => {
      const context = await fresh();
      const [p1, p2] = [await harnessPage(context), await harnessPage(context)];
      expect(await call(p1, "open")).toBe("ok"); expect(await call(p2, "open")).toBe("ok");
      expect(await call(p1, "commitMany", 1, 2)).toEqual(["ok", "ok"]);
      await call(p1, "tamperHash", 1);
      expect(await Promise.all([call(p1, "quarantineCorrupt"), call(p2, "commit", 1)])).toEqual([1, "duplicate"]);
      expect(await call(p1, "commit", 1)).toBe("duplicate");
      await p2.reload(); await p2.addScriptTag({ content: bundle });
      expect(await call(p2, "open")).toBe("ok");
      expect(await call(p2, "commit", 1)).toBe("duplicate");
      await context.close();
    });

    test("final review: a damaged deletion mark is never removed and never re-activates the account, also after reload", async () => {
      const context = await fresh();
      const p1 = await harnessPage(context);
      expect(await call(p1, "open")).toBe("ok");
      await call(p1, "deleteThenDamageMark");
      expect(await call(p1, "quarantineCorrupt")).toBe(0); // the damaged account row is never removed
      const attempts = (await call(p1, "reactivationAttempts")) as Record<string, string>;
      for (const k of ["bind", "switchEpoch", "commit"]) expect(attempts[k]).not.toBe("ok");
      expect(attempts.erase).toBe("corrupt");
      await p1.reload(); await p1.addScriptTag({ content: bundle });
      expect(await call(p1, "open")).not.toBe("ok"); // still not active after a reload
      await context.close();
    });

    test("hardening: a forged hash is never stored, erase needs a confirmed deletion, a pruned receipt replays as settled", async () => {
      const context = await fresh();
      const page = await harnessPage(context);
      expect(await call(page, "open")).toBe("ok");
      expect(await call(page, "forgedCommit", 1)).toBe("invalid");
      expect(await call(page, "commit", 2)).toBe("ok");
      expect(await call(page, "eraseUnmarked")).toBe("not_deleted");
      expect(await call(page, "settleAndPrune", 2)).toBe(1);
      await page.reload(); await page.addScriptTag({ content: bundle });
      expect(await call(page, "open")).toBe("ok");
      expect(await call(page, "replayAnswer", 2, "3")).toBe("settled");
      expect(await call(page, "replayAnswer", 2, "4")).toBe("receipt_mismatch");
      const v = await view(page);
      expect(v.commands).toEqual([]); expect(v.nextSeq).toBe(2); // only the real command ever took a seq
      await context.close();
    });

    test("quota exceeded: the failing transaction is rolled back whole", async () => {
      test.skip(engine !== "chromium", `${engine}: no quota control in Playwright — covered in Chromium (real) and unit (injected)`);
      const context = await fresh();
      const page = await harnessPage(context);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Storage.overrideQuotaForOrigin", { origin: "http://localhost:3000", quotaSize: 400 * 1024 });
      expect(await call(page, "open")).toBe("ok");
      const results: string[] = [];
      for (let i = 1; i <= 40 && !results.includes("quota"); i++) results.push((await call(page, "commit", i, 60_000)) as string);
      expect(results).toContain("quota");
      const v = await view(page);
      expectWhole(v);
      expect(v.commands).toHaveLength(results.filter((r) => r === "ok").length);
      await context.close();
    });
  });
}
