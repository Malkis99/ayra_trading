/**
 * SYNC-05: the sync runtime (coordinator + IndexedDB lease + delivery) in REAL Chromium, Firefox and WebKit: several
 * tabs over one database, a leader tab closed without releasing, a crash after the server committed but before the
 * answer was recorded, and no request after stop. One Node-side idempotent fake server is shared by every tab.
 * Pages are blank documents on http://localhost:3000/__sync-rt/… fulfilled by Playwright routing (no app code runs).
 */
import { buildSync } from "esbuild";
import { test, expect, chromium, firefox, webkit, type Browser, type BrowserContext, type BrowserType, type Page } from "@playwright/test";

const URL = "http://localhost:3000/__sync-rt/harness";
test.describe.configure({ timeout: 180_000 });
// WebKit commits strict-durability transactions slowly on some hosts: generous, still bounded, lease timings
const CONFIG = { leaseRenewMs: 1000, leaseTtlMs: 4000, leaseCheckMs: 500, pollMs: 2000, requestTimeoutMs: 30_000, backoffBaseMs: 200, backoffMaxMs: 1000 };
let bundle = "";
test.beforeAll(() => {
  bundle = buildSync({ entryPoints: ["e2e/helpers/sync-runtime-harness.ts"], bundle: true, write: false, format: "iife", platform: "browser",
    target: "es2019", tsconfig: "tsconfig.json", logLevel: "silent" }).outputFiles[0].text;
});

interface Cmd { operationId: string; dataEpoch: string; requestHash: string }
/** One stored result per operationId (a replay repeats it); `hangAfterApply` commits on the server and never answers. */
class Server {
  results = new Map<string, { hash: string; revision: string }>();
  sends: string[] = [];
  applies = 0;
  hangAfterApply = new Set<string>();
  /** every request is cut off before the server commits it (no answer, no effect) */
  hangAll = false;
  send(cmd: Cmd): Promise<unknown> {
    this.sends.push(cmd.operationId);
    if (this.hangAll) return new Promise(() => undefined);
    let r = this.results.get(cmd.operationId);
    let status = "replay";
    if (!r) { this.applies++; r = { hash: cmd.requestHash, revision: String(this.results.size + 1) }; this.results.set(cmd.operationId, r); status = "done"; }
    if (r.hash !== cmd.requestHash) return Promise.resolve({ kind: "refused", code: "hash_mismatch" });
    if (this.hangAfterApply.delete(cmd.operationId)) return new Promise(() => undefined);
    return Promise.resolve({ kind: "answer", answer: { status, operationId: cmd.operationId, dataEpoch: cmd.dataEpoch, outcome: "applied", revision: r.revision,
      cursor: r.revision, conflictReason: null, conflictRevision: null } });
  }
  read(req: { account: string; project: string; dataEpoch: string; after: string }) {
    return { kind: "page", page: { account: req.account, project: req.project, dataEpoch: req.dataEpoch, after: req.after, head: req.after, changes: [] } };
  }
}

type Call = (page: Page, method: string, ...args: unknown[]) => Promise<unknown>;
const call: Call = (page, method, ...args) => page.evaluate(({ m, a }) => (globalThis as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>).SyncRuntime[m](...a), { m: method, a: args });
async function tab(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto(URL);
  await page.addScriptTag({ content: bundle });
  return page;
}
const allApplied = async (page: Page, count: number) => expect.poll(async () => ((await call(page, "states")) as Array<[string, string]>).filter((s) => s[1] === "applied").length, { timeout: 90_000 }).toBe(count);
const stateOf = async (page: Page) => ((await call(page, "status")) as { state: string } | null)?.state;

const ENGINES: ReadonlyArray<[string, BrowserType]> = [["chromium", chromium], ["firefox", firefox], ["webkit", webkit]];
for (const [engine, type] of ENGINES) {
  test.describe(`SYNC-05 runtime over real IndexedDB — ${engine}`, () => {
    let browser: Browser;
    test.beforeAll(async () => { browser = await type.launch(); });
    test.afterAll(async () => { await browser?.close(); });
    async function fresh() {
      const context = await browser.newContext();
      const server = new Server();
      await context.route("**/__sync-rt/**", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>sync rt</title>" }));
      await context.exposeFunction("__syncSend", (cmd: Cmd) => server.send(cmd));
      await context.exposeFunction("__syncRead", (req: Parameters<Server["read"]>[0]) => server.read(req));
      return { context, server };
    }

    test("two tabs: one leader, one follower; every command applied exactly once; the leader's tab closes → the follower takes over", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context), p2 = await tab(context);
      expect(await call(p1, "bind")).toBe("ok");
      await call(p1, "enqueue", 1, 6);
      await Promise.all([call(p1, "start", CONFIG), call(p2, "start", CONFIG)]);
      await allApplied(p1, 6);
      await expect.poll(async () => [await stateOf(p1), await stateOf(p2)].sort().join(","), { timeout: 30_000 }).toBe("FOLLOWER,LEADER");
      expect(server.applies).toBe(6);
      const leader = (await stateOf(p1)) === "LEADER" ? p1 : p2, follower = leader === p1 ? p2 : p1;
      const before = (await call(follower, "lease")) as { token: number };
      await leader.close(); // no stop(), no release: the heartbeat simply ends
      await call(follower, "enqueue", 7, 2);
      await allApplied(follower, 8);
      expect(await stateOf(follower)).toBe("LEADER");
      expect(((await call(follower, "lease")) as { token: number }).token).toBeGreaterThan(before.token);
      expect(server.applies).toBe(8);
      await context.close();
    });

    test("crash after the server committed, before the answer was recorded: another tab recovers and settles it by replay", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context);
      expect(await call(p1, "bind")).toBe("ok");
      await call(p1, "enqueue", 1, 1);
      server.hangAfterApply.add("20000000-0000-4000-8000-000000000001");
      await call(p1, "start", CONFIG);
      await expect.poll(() => server.applies, { timeout: 30_000 }).toBe(1);
      expect(await call(p1, "states")).toEqual([["001", "sending"]]);
      await p1.close();
      const p2 = await tab(context);
      await call(p2, "start", CONFIG);
      await allApplied(p2, 1);
      expect(server.applies).toBe(1);
      expect(server.sends.length).toBe(2); // same operationId, delivered again, answered by the server's stored result
      await context.close();
    });

    test("FIX-01: stop() while the lease acquisition is in progress leaves no lease and no request", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context);
      expect(await call(p1, "bind")).toBe("ok");
      await call(p1, "enqueue", 1, 2);
      await call(p1, "parkAcquisition");
      await call(p1, "start", CONFIG);
      await expect.poll(() => call(p1, "acquisitionParked"), { timeout: 30_000 }).toBe(true);
      await call(p1, "beginStop");
      expect(await call(p1, "finishStop")).toBe("STOPPED");
      await p1.waitForTimeout(3000);
      expect(await call(p1, "lease")).toMatchObject({ held: false });
      expect(server.sends).toHaveLength(0);
      expect(await call(p1, "states")).toEqual([["001", "pending"], ["002", "pending"]]);
      await context.close();
    });

    test("FIX-08: stop() between the committed claim and the send: nothing is sent, the command stays recoverable and is delivered once later", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context);
      expect(await call(p1, "bind")).toBe("ok");
      await call(p1, "enqueue", 1, 1);
      await call(p1, "parkClaim");
      await call(p1, "start", CONFIG);
      await expect.poll(() => call(p1, "claimParked"), { timeout: 30_000 }).toBe(true);
      expect(await call(p1, "states")).toEqual([["001", "sending"]]); // committed in the real IndexedDB, nothing sent yet
      await call(p1, "beginStop");
      expect(await call(p1, "finishStop")).toBe("STOPPED");
      await p1.waitForTimeout(3000);
      expect(server.sends).toHaveLength(0);
      expect(await call(p1, "lease")).toMatchObject({ held: false });
      expect(await call(p1, "states")).toEqual([["001", "unknown"]]);
      await call(p1, "start", CONFIG); // a later coordinator delivers the very same operation
      await allApplied(p1, 1);
      expect(server.applies).toBe(1);
      expect(server.sends).toHaveLength(1);
      await context.close();
    });

    test("FIX-02: offline with requests in flight aborts them, keeps the commands, releases the lease; online resumes with the same operations", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context);
      expect(await call(p1, "bind")).toBe("ok");
      await call(p1, "enqueue", 1, 3);
      server.hangAll = true;
      await call(p1, "start", { ...CONFIG, maxInFlight: 3, requestTimeoutMs: 120_000 });
      await expect.poll(() => server.sends.length, { timeout: 30_000 }).toBe(3);
      await call(p1, "setOnline", false);
      await expect.poll(() => stateOf(p1), { timeout: 30_000 }).toBe("OFFLINE");
      expect(await call(p1, "states")).toEqual([["001", "unknown"], ["002", "unknown"], ["003", "unknown"]]);
      expect(await call(p1, "lease")).toMatchObject({ held: false });
      await p1.waitForTimeout(3000);
      expect(server.sends).toHaveLength(3);
      server.hangAll = false;
      await call(p1, "setOnline", true);
      await allApplied(p1, 3);
      expect(server.applies).toBe(3);
      expect(server.sends).toHaveLength(6);
      expect(server.sends.slice(3).sort()).toEqual([...server.sends.slice(0, 3)].sort());
      await context.close();
    });

    test("FIX-04: a damaged lease after several terms fails closed; after quarantine the term counter continues above it and the old claim is recovered", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context);
      expect(await call(p1, "bind")).toBe("ok");
      await call(p1, "enqueue", 1, 1);
      expect(await call(p1, "threeTermsThenDamage")).toEqual({ token: 3, claim: "3", readable: "corrupt" });
      await call(p1, "start", CONFIG);
      await expect.poll(() => stateOf(p1), { timeout: 30_000 }).toBe("BLOCKED");
      expect(server.sends).toHaveLength(0);
      await call(p1, "stop");
      expect(await call(p1, "quarantine")).toBe(1);
      await call(p1, "start", CONFIG);
      await allApplied(p1, 1);
      expect(((await call(p1, "lease")) as { token: number }).token).toBeGreaterThan(3);
      expect(server.applies).toBe(1);
      await context.close();
    });

    test("after stop no request is made, even with new commands and time passing", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context);
      expect(await call(p1, "bind")).toBe("ok");
      await call(p1, "start", CONFIG);
      await expect.poll(() => stateOf(p1), { timeout: 30_000 }).toBe("LEADER");
      expect(await call(p1, "stop")).toBe("STOPPED");
      const sends = server.sends.length;
      await call(p1, "enqueue", 1, 2);
      await p1.waitForTimeout(3000);
      expect(server.sends.length).toBe(sends);
      expect(await call(p1, "states")).toEqual([["001", "pending"], ["002", "pending"]]);
      expect(await call(p1, "lease")).toMatchObject({ held: false });
      await context.close();
    });
  });
}
