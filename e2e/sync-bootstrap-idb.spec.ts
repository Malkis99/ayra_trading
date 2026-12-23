/**
 * SYNC-05B step 4: the client bootstrap coordinator in REAL Chromium, Firefox and WebKit: two tabs signing in at once, a
 * tab that dies after the server committed the provisioning, offline at the first sign-in, sign-out during a request.
 * One Node-side fake server is shared by every tab. Pages are blank documents fulfilled by Playwright (no app code runs).
 */
import { buildSync } from "esbuild";
import { test, expect, chromium, firefox, webkit, type Browser, type BrowserContext, type BrowserType, type Page } from "@playwright/test";
import { ACCOUNT_DOMAINS } from "../lib/sync/registry";

const URL = "http://localhost:3000/__sync-boot/harness";
const A = "00000000-0000-4000-8000-0000000000a1";
test.describe.configure({ timeout: 120_000 });
let bundle = "";
test.beforeAll(() => {
  bundle = buildSync({ entryPoints: ["e2e/helpers/sync-bootstrap-harness.ts"], bundle: true, write: false, format: "iife", platform: "browser",
    target: "es2019", tsconfig: "tsconfig.json", logLevel: "silent" }).outputFiles[0].text;
});

/** One control record per account, whatever the number of calls; `hang` commits and never answers. */
class Server {
  reads = 0;
  provisions = 0;
  created = 0;
  hangProvision = false;
  hangRead = false;
  read(): Promise<unknown> {
    this.reads++;
    if (this.hangRead) return new Promise(() => undefined);
    const control = this.created ? { dataEpoch: "5", controlRevision: "5", lifecycle: "active" } : null;
    return Promise.resolve({ kind: "answer", answer: {
      account: A, project: "e2e-project", protocolVersion: 1, schemaVersion: 2, capabilities: [], control,
      eligibility: control ? { status: "existing", reason: "active" } : { status: "new_eligible", reason: null },
      migration: "unavailable", timezonePolicy: "unavailable", head: control ? "0" : null,
      coverage: ACCOUNT_DOMAINS.map((domain) => ({ domain, state: "not_implemented" })), snapshot: null } });
  }
  provision(): Promise<unknown> {
    this.provisions++;
    const outcome = this.created ? "replay" : "provisioned";
    this.created = 1;
    if (this.hangProvision) return new Promise(() => undefined);
    return Promise.resolve({ kind: "answer", answer: { outcome, lifecycle: "active", dataEpoch: "5", controlRevision: "5", audit: "present", provenance: "rpc" } });
  }
}

const call = (page: Page, method: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(({ m, a }) => (globalThis as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>).SyncBootstrap[m](...a), { m: method, a: args });
async function tab(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto(URL);
  await page.addScriptTag({ content: bundle });
  return page;
}
const reaches = (page: Page, state: string) =>
  expect.poll(async () => ((await call(page, "status")) as { state: string } | null)?.state, { timeout: 30_000 }).toBe(state);

const ENGINES: ReadonlyArray<[string, BrowserType]> = [["chromium", chromium], ["firefox", firefox], ["webkit", webkit]];
for (const [engine, type] of ENGINES) {
  test.describe(`SYNC-05B bootstrap over real IndexedDB — ${engine}`, () => {
    let browser: Browser;
    test.beforeAll(async () => { browser = await type.launch(); });
    test.afterAll(async () => { await browser?.close(); });
    async function fresh() {
      const context = await browser.newContext(), server = new Server();
      await context.route("**/__sync-boot/**", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>sync boot</title>" }));
      await context.exposeFunction("__bootRead", () => server.read());
      await context.exposeFunction("__bootProvision", () => server.provision());
      return { context, server };
    }

    test("two tabs of a new account at once: both READY on one epoch, the store is bound", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context), p2 = await tab(context);
      await Promise.all([call(p1, "start"), call(p2, "start")]);
      await Promise.all([reaches(p1, "READY"), reaches(p2, "READY")]);
      expect(server.created).toBe(1);
      expect([await call(p1, "epoch"), await call(p2, "epoch"), await call(p1, "bound")]).toEqual(["5", "5", "5"]);
      await context.close();
    });

    test("the tab dies after the server committed: the next one is READY without a second provisioning", async () => {
      const { context, server } = await fresh();
      server.hangProvision = true;
      const p1 = await tab(context);
      await call(p1, "start");
      await reaches(p1, "PROVISIONING");
      await expect.poll(() => server.created).toBe(1);
      await p1.close();
      const p2 = await tab(context);
      expect(await call(p2, "bound")).toBeNull();
      await call(p2, "start");
      await reaches(p2, "READY");
      expect(server.provisions).toBe(1);
      await context.close();
    });

    test("offline at the first sign-in asks nothing; sign-out during a request binds nothing", async () => {
      const { context, server } = await fresh();
      const p1 = await tab(context);
      await call(p1, "setOnline", false);
      await call(p1, "start");
      await reaches(p1, "OFFLINE");
      expect(server.reads).toBe(0);
      server.hangRead = true;
      await call(p1, "setOnline", true);
      await expect.poll(() => server.reads).toBe(1);
      await call(p1, "signOut");
      await reaches(p1, "STOPPED");
      expect([await call(p1, "epoch"), await call(p1, "bound"), server.provisions]).toEqual([null, null, 0]);
      await context.close();
    });
  });
}
