/**
 * SYNC-06: the manifest over the browser stores as the PRODUCT writes them (its own modules create and fill the databases
 * here), plus damage, newer builds, foreign spaces, unavailable storage and changes during the capture.
 */
import "fake-indexeddb/auto";
import { IDBFactory, IDBObjectStore as FakeObjectStore } from "fake-indexeddb";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENT_JOURNAL_SCHEMA_VERSION } from "@/lib/journal/repository";
import { AppStorage } from "@/lib/storage";
import { fakeLocks } from "@/lib/storage/fake-locks.test-helper";
import { browserCommitLog } from "@/lib/storage/game-rev-counter";
import { IndexedDBAttachmentRepository } from "@/lib/storage/indexeddb-repository";
import { RiskStore } from "@/lib/storage/journal-risk-store";
import { FOCUS_DATABASE, openFocusDatabase } from "@/lib/storage/market-focus-db";
import { readFenced, setFenceDepsForTests, writeFenced } from "@/lib/storage/space-fence";
import { BrowserPriorityStore } from "@/lib/storage/watchlist-priorities";
import { createSyncLocalStore } from "../local";
import { ALL_STORES } from "../local/schema";
import { captureSyncScope } from "../scope";
import { DATABASE_CONTRACTS, localKeyContract } from "../storage-registry";
import { captureDeviceManifest, type CaptureOptions, type CaptureOwner, type DeviceManifest } from "./capture";
import { classifyDatabase, classifyLocalKey, DATABASES, JSON_KEYS, parseSpace, recordName, SCHEMA_VERSIONS } from "./sources";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const SA = `account:${A}`, SB = `account:${B}`;
let idb: IDBFactory;
const ownerOf = (space: string): CaptureOwner => ({ space, authGeneration: 1, project: "test-project", dataEpoch: null });
const options = (space: string, more: Partial<CaptureOptions> = {}): CaptureOptions =>
  ({ owner: () => ownerOf(space), storage: () => localStorage, idb: () => idb, wallClock: () => 0, ...more });
async function capture(space = SA, more: Partial<CaptureOptions> = {}): Promise<DeviceManifest> {
  const r = await captureDeviceManifest(options(space, more));
  if (r.kind !== "manifest") throw new Error(r.reason);
  return r.manifest;
}
const find = (m: DeviceManifest, store: string, name: string) => m.sources.find((s) => s.store === store && s.name === name);
const put = (id: string, key: string, value: string) => localStorage.setItem(`ayra:${id}:${key}`, value);

/** Opens (creating when asked) a database outside the product code and runs one write. */
function raw(name: string, version: number | undefined, upgrade: ((db: IDBDatabase) => void) | null, store: string, write: (s: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const r = idb.open(name, version);
    r.onupgradeneeded = () => upgrade?.(r.result);
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction(store, "readwrite");
      write(tx.objectStore(store));
      tx.oncomplete = () => { r.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  });
}
/** Every record of every database and every key: to prove a capture changed nothing. */
async function everything() {
  const out: Record<string, unknown> = { local: Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])) };
  for (const { name, version } of await idb.databases()) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = idb.open(name!); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    for (const store of Array.from(db.objectStoreNames)) out[`${name}@${version}/${store}`] = await new Promise((resolve, reject) => {
      const s = db.transaction(store, "readonly").objectStore(store), keys = s.getAllKeys(), values = s.getAll();
      values.onsuccess = () => resolve([keys.result, values.result]); values.onerror = () => reject(values.error);
    });
    db.close();
  }
  return out;
}

/** The space filled through the product's own modules. */
async function fill(id: string, space = `account:${id}`) {
  AppStorage.setUserId(id);
  AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: id, xp: 5 }));
  AppStorage.setItem("ayra_journal_v1", JSON.stringify({ schemaVersion: CURRENT_JOURNAL_SCHEMA_VERSION, trades: [{ id: "t1" }] }));
  AppStorage.setItem("ayra_sync_outbox", "[]");
  AppStorage.setItem("ayra_journal_unit", "R");
  const { planDrafts } = await import("@/lib/storage/plan-drafts");
  await planDrafts.put({ id: `draft-${id}`, scope: space } as never);
  const image = new Blob(["png"], { type: "image/png" });
  await new IndexedDBAttachmentRepository(id).addAttachment({ id: "att-1", tradeId: "t1", createdAt: "2026-12-01T00:00:00Z", originalBlob: image, previewBlob: image } as never);
  const focus = await openFocusDatabase(FOCUS_DATABASE);
  await new Promise<void>((resolve) => {
    const tx = focus.transaction(["entries", "preferences"], "readwrite");
    tx.objectStore("entries").put({ spaceId: space, instrumentId: "EURUSD", note: id });
    tx.objectStore("preferences").put({ spaceId: space });
    tx.oncomplete = () => { focus.close(); resolve(); };
  });
  await new BrowserPriorityStore().update(id, (c) => ({ ...c, touched: 1 }) as never);
  await new RiskStore().change(space, 0, (b) => b, () => true, "op-1");
  await browserCommitLog(space)!.record(3, "c3");
  await writeFenced(space, ["academy-progress"], (await readFenced(space, [])).epoch, () => ({ puts: { "academy-progress": '{"v":1}' }, value: null }));
  const ctx = { confirmedUserId: id, project: "test-project", dataEpoch: "5", controlRevision: "5", lifecycle: "active" as const, activeSpace: space, loadedSpace: space, authGeneration: 1, spaceGeneration: 1 };
  const store = createSyncLocalStore({ idb });
  await store.bindAccount(captureSyncScope(ctx)!, () => ctx);
  await store.close();
}

beforeEach(async () => {
  vi.resetModules(); // plan-drafts keeps its connection in the module
  localStorage.clear();
  idb = new IDBFactory();
  vi.stubGlobal("indexedDB", idb);
  AppStorage.setUserId(null);
  setFenceDepsForTests({ idb, locks: fakeLocks(), lockTimeoutMs: 300 });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); setFenceDepsForTests(null); });

describe("what is on the device", () => {
  it("finds every store the product filled, classified, readable and complete", async () => {
    await fill(A);
    const m = await capture();
    expect(m.issues).toEqual([]);
    expect(m).toMatchObject({ v: 1, space: SA, project: "test-project", stable: true, complete: true });
    expect(m.sources.filter((s) => s.state !== "ok")).toEqual([]);
    expect(m.sources.map((s) => `${s.store}:${s.name}`)).toEqual(expect.arrayContaining([
      "local:ayra_demo_v1", "local:ayra_journal_v1", "local:ayra_sync_outbox", "local:ayra_journal_unit", `ayra-plan-drafts/drafts:draft-${A}`,
      "ayra_attachments_v1/attachments:att-1", "ayra_market_focus_v1/entries:EURUSD", "ayra_market_focus_v1/preferences:", "ayra_watchlist_priorities_v1/accounts:",
      "ayra-journal-risk-v1/spaces:", "ayra_game_sync/commits:", "ayra_space_fence/records:academy-progress", "ayra_sync_v1/accounts:test-project"]));
    expect(find(m, "ayra_space_fence/records", "academy-progress")).toMatchObject({ domain: "academy", handling: "domain-adapter" });
    expect(m.absent).toContain("local/ayra_trade_draft");
    expect(m.absent).toContain("ayra_sync_v1/outbox");
    expect(m.absent.some((x) => m.sources.some((s) => x === `local/${s.name}` && s.store === "local"))).toBe(false);
  });

  it("an empty device: nothing found, everything absent, and that is complete — no database is created", async () => {
    const m = await capture();
    expect(m).toMatchObject({ sources: [], issues: [], complete: true });
    expect(m.absent).toContain("local/ayra_demo_v1");
    expect(await idb.databases()).toEqual([]);
  });

  it("holds names, sizes and hashes only — no content", async () => {
    await fill(A);
    put(A, "ayra_trade_draft", '{"note":"СЕКРЕТНАЯ ЗАМЕТКА"}');
    expect(JSON.stringify(await capture())).not.toMatch(/СЕКРЕТНАЯ|"xp"|image\/png/);
  });

  it("two devices of one account: the same content has the same id, one difference shows in exactly one source", async () => {
    await fill(A);
    const laptop = await capture(SA, { wallClock: () => 1, build: "x" });
    expect((await capture(SA, { wallClock: () => 2 })).id).toBe(laptop.id);
    put(A, "ayra_journal_v1", JSON.stringify({ schemaVersion: 6, trades: [{ id: "t1" }, { id: "t2" }] }));
    const phone = await capture();
    expect(phone.id).not.toBe(laptop.id);
    expect(phone.sources.filter((s) => find(laptop, s.store, s.name)?.hash !== s.hash).map((s) => s.name)).toEqual(["ayra_journal_v1"]);
  });
});

describe("read-only", () => {
  it("changes no key, no record, no version, and opens only readonly transactions", async () => {
    await fill(A); await fill(B);
    put(A, "ayra_demo_v1", "{broken");
    const before = await everything();
    const set = vi.spyOn(Storage.prototype, "setItem"), remove = vi.spyOn(Storage.prototype, "removeItem"), clear = vi.spyOn(Storage.prototype, "clear");
    await capture(); await capture("guest");
    expect([set, remove, clear].map((s) => s.mock.calls.length)).toEqual([0, 0, 0]);
    expect(await everything()).toEqual(before);
  });

  it("has no write, network or AppStorage code; nothing in the product imports it; importing it touches no storage", async () => {
    for (const f of readdirSync(__dirname).filter((n) => n.endsWith(".ts") && !n.includes(".test"))) {
      const src = readFileSync(join(__dirname, f), "utf8");
      expect(src).not.toMatch(/readwrite|\.setItem|\.removeItem|\.clear\(|deleteDatabase|createObjectStore|\bfetch\s*\(|XMLHttpRequest|sendBeacon|console\./);
      expect(src).not.toMatch(/from "@\/lib\/storage"|storage\/index/);
    }
    const root = join(__dirname, "../../..");
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test[.-]/.test(e.name) ? [join(dir, e.name)] : []);
    expect(["app", "components", "lib"].flatMap((d) => walk(join(root, d))).filter((f) => !f.startsWith(__dirname) && /sync\/manifest|\.\/manifest"/.test(readFileSync(f, "utf8")))).toEqual([]);
    const get = vi.spyOn(Storage.prototype, "getItem"), set = vi.spyOn(Storage.prototype, "setItem");
    vi.resetModules();
    await import("./index");
    expect([get.mock.calls.length, set.mock.calls.length]).toEqual([0, 0]);
  });
});

describe("other people's and private data", () => {
  it("A's manifest is the same with or without B and the guest on the device, and their values are never read", async () => {
    await fill(A);
    const alone = await capture();
    await fill(B);
    AppStorage.setUserId(null);
    localStorage.setItem("ayra_demo_v1", '{"name":"guest"}');
    const get = vi.spyOn(Storage.prototype, "getItem");
    const m = await capture();
    expect(m.id).toBe(alone.id);
    expect(get.mock.calls.map(([k]) => k).filter((k) => !k.startsWith(`ayra:${A}:`))).toEqual([]);
    expect(m.skipped.otherSpace).toBeGreaterThan(0);
    expect(JSON.stringify(m)).not.toContain(B);
  });

  it("the guest space is separate and has no account-only stores", async () => {
    await fill(A);
    AppStorage.setUserId(null);
    localStorage.setItem("ayra_demo_v1", '{"name":"guest"}');
    const m = await capture("guest");
    expect(m.sources.map((s) => `${s.store}:${s.name}`)).toEqual(["local:ayra_demo_v1"]);
    expect(m.absent.some((x) => x.startsWith("ayra_sync_v1") || x.startsWith("ayra_watchlist"))).toBe(false);
    expect(JSON.stringify(m)).not.toContain(A);
  });

  it("auth tokens, device keys, the registration draft and other apps' keys are counted, not named and not read", async () => {
    for (const k of ["sb-project-auth-token", "theme", "ayra_registration_draft", "ayra_auth_event", `ayra_account_deleted:${B}`, "ayra_storage_schema_version"]) localStorage.setItem(k, "secret");
    const get = vi.spyOn(Storage.prototype, "getItem");
    const m = await capture("guest");
    expect(get).not.toHaveBeenCalled();
    expect(m).toMatchObject({ sources: [], skipped: { foreign: 2 } });
    expect(JSON.stringify(m)).not.toMatch(/sb-|registration|theme/);
  });
});

describe("SM-001, SM-005: other owners' names and records", () => {
  it("view-state keys that carry an owner in their name are counted, not named and not read — for the guest and for the account", async () => {
    for (const k of [`ayra.profile.scroll.v1:${encodeURIComponent(SA)}:desktop:stats`, `ayra.profile.statistics.v1:${SA}`]) localStorage.setItem(k, "1");
    const get = vi.spyOn(Storage.prototype, "getItem");
    for (const [space, skipped] of [["guest", { device: 2, otherSpace: 0 }], [SA, { device: 0, otherSpace: 2 }]] as const) {
      const m = await capture(space);
      expect(m).toMatchObject({ sources: [], skipped, complete: true });
      expect(JSON.stringify({ ...m, space: "" })).not.toContain(A);
    }
    expect(get).not.toHaveBeenCalled();
  });

  /** Two accounts in the sync database, each with a queued command. */
  async function syncOf(id: string, n: number) {
    const space = `account:${id}`, ctx = { confirmedUserId: id, project: "test-project", dataEpoch: "5", controlRevision: "5", lifecycle: "active" as const, activeSpace: space, loadedSpace: space, authGeneration: 1, spaceGeneration: 1 };
    const store = createSyncLocalStore({ idb }), scope = captureSyncScope(ctx)!, now = () => ctx;
    await store.bindAccount(scope, now);
    const prepared = await store.prepareCommand(scope, `20000000-0000-4000-8000-00000000000${n}`, { domain: "journal", kind: "journal.mutate", entityId: `t${n}`, action: "create", expectedRevision: null }, { n }, now);
    await store.commitLocalChange(scope, prepared, now);
    await store.close();
  }

  it("another account's sync records are never opened, so damage in them says nothing about this account", async () => {
    await syncOf(A, 1);
    const alone = await capture();
    await syncOf(B, 2);
    const get = vi.spyOn(FakeObjectStore.prototype, "get");
    const m = await capture();
    expect(m.id).toBe(alone.id);
    expect(m.complete).toBe(true);
    expect(m.sources.filter((s) => s.store.startsWith("ayra_sync_v1")).map((s) => s.store)).toEqual(["ayra_sync_v1/accounts", "ayra_sync_v1/entities", "ayra_sync_v1/outbox"]);
    expect(JSON.stringify(get.mock.calls)).not.toMatch(new RegExp(`${B}|000000000002`));
  });

  it("a sync record without an owner is not in the owner index: reported, not lost", async () => {
    await syncOf(A, 1);
    await raw("ayra_sync_v1", undefined, null, "outbox", (s) => s.put({ operationId: "lost" }));
    const m = await capture();
    expect(m.issues).toEqual([{ code: "unattributed_records", where: "ayra_sync_v1/outbox", count: 1 }]);
    expect(m.complete).toBe(false);
  });

  it("the owner index is missing (a damaged or foreign schema): the store is unreadable, never empty", async () => {
    await raw("ayra_sync_v1", 2, (db) => db.createObjectStore("outbox", { keyPath: "operationId" }), "outbox", (s) => s.put({ operationId: "x", project: "p", account: A }));
    const m = await capture();
    expect(m.issues).toEqual([{ code: "store_unreadable", where: "ayra_sync_v1/outbox", count: 1 }]);
    expect(m.absent).not.toContain("ayra_sync_v1/outbox");
  });
});

describe("damage is shown, never taken for empty", () => {
  it("broken JSON, a wrong shape and a lone surrogate are corrupt — still hashed as they are", async () => {
    put(A, "ayra_demo_v1", '{"xp":'); put(A, "ayra_journal_v1", "[]"); put(A, "ayra_sync_outbox", "null"); put(A, "ayra_journal_unit", "\uD800");
    const m = await capture();
    for (const name of ["ayra_demo_v1", "ayra_journal_v1", "ayra_sync_outbox", "ayra_journal_unit"]) expect(find(m, "local", name)).toMatchObject({ state: "corrupt", hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(m.complete).toBe(true); // everything was READ; `state` says what is damaged
  });

  it("a journal or a database of a newer build is 'newer', not damage", async () => {
    put(A, "ayra_journal_v1", JSON.stringify({ schemaVersion: 99, trades: [] }));
    await raw("ayra_game_sync", 9, (db) => db.createObjectStore("commits"), "commits", (s) => s.put({ rev: 1 }, SA));
    const m = await capture();
    expect(find(m, "local", "ayra_journal_v1")?.state).toBe("newer");
    expect(find(m, "ayra_game_sync/commits", "")?.state).toBe("newer");
  });

  it("a damaged Academy record is corrupt", async () => {
    await writeFenced(SA, ["academy-progress"], 0, () => ({ puts: { "academy-progress": "{" }, value: null }));
    expect(find(await capture(), "ayra_space_fence/records", "academy-progress")?.state).toBe("corrupt");
  });

  it("an unknown key, store, database or fenced record makes the manifest incomplete and is not read", async () => {
    put(A, "ayra_brand_new_feature", "x");
    await raw("ayra_brand_new_db", 1, (db) => db.createObjectStore("s"), "s", (s) => s.put(1, 1));
    await raw("ayra_game_sync", 2, (db) => { db.createObjectStore("commits"); db.createObjectStore("extra"); }, "extra", (s) => s.put(1, SA));
    await raw("ayra_space_fence", 1, (db) => { db.createObjectStore("spaces"); db.createObjectStore("records"); }, "records", (s) => s.put("{}", [SA, "new-record"]));
    const get = vi.spyOn(Storage.prototype, "getItem");
    const m = await capture();
    expect(get).not.toHaveBeenCalled();
    expect(m.complete).toBe(false);
    expect(find(m, "local", "ayra_brand_new_feature")).toMatchObject({ state: "unclassified", hash: null, bytes: null });
    expect(find(m, "ayra_space_fence/records", "new-record")?.state).toBe("unclassified");
    expect(m.issues.map((i) => `${i.code} ${i.where}`)).toEqual(["unclassified_database ayra_brand_new_db", "unclassified_store ayra_game_sync/extra"]);
  });

  it("a record without a readable owner is reported, not dropped", async () => {
    await raw("ayra-plan-drafts", 1, (db) => db.createObjectStore("drafts", { keyPath: "id" }), "drafts", (s) => { s.put({ id: "lost" }); s.put({ id: "b", scope: SB }); });
    const m = await capture();
    expect(m.issues).toEqual([{ code: "unattributed_records", where: "ayra-plan-drafts/drafts", count: 1 }]);
    expect(m.complete).toBe(false);
    expect(m.absent).not.toContain("ayra-plan-drafts/drafts");
  });
});

describe("what cannot be read is said", () => {
  it("localStorage blocked: an issue, not an empty space", async () => {
    const m = await capture(SA, { storage: () => { throw new DOMException("blocked", "SecurityError"); } });
    expect(m).toMatchObject({ complete: false, issues: [{ code: "storage_unavailable", where: "local" }] });
    expect(m.absent.some((x) => x.startsWith("local/"))).toBe(false);
  });

  it("no IndexedDB, or it throws", async () => {
    put(A, "ayra_demo_v1", "{}");
    for (const get of [() => null, () => { throw new Error("x"); }]) {
      const m = await capture(SA, { idb: get });
      expect(m.issues).toEqual([{ code: "database_unavailable", where: "databases", count: 1 }]);
      expect(find(m, "local", "ayra_demo_v1")?.state).toBe("ok");
    }
  });

  it("a browser that cannot list databases: known ones are read, nothing is created, and it is not called complete", async () => {
    await fill(A);
    const before = (await idb.databases()).map((d) => d.name).sort();
    const m = await capture(SA, { idb: () => ({ open: idb.open.bind(idb) }) as unknown as IDBFactory });
    expect(m.issues).toEqual([{ code: "database_listing_unavailable", where: "databases", count: 1 }]);
    expect(find(m, "ayra_attachments_v1/attachments", "att-1")?.state).toBe("ok");
    const empty = new IDBFactory();
    await capture(SB, { idb: () => ({ open: empty.open.bind(empty) }) as unknown as IDBFactory });
    expect(await empty.databases()).toEqual([]);
    expect((await idb.databases()).map((d) => d.name).sort()).toEqual(before);
  });

  it("a database that never answers is unavailable after a bounded wait; the others are still read", async () => {
    await fill(A);
    const hanging = { databases: () => idb.databases(), open: (name: string) => (name === "ayra_game_sync" ? ({} as IDBOpenDBRequest) : idb.open(name)) } as unknown as IDBFactory;
    const m = await capture(SA, { idb: () => hanging, openTimeoutMs: 20 });
    expect(m.issues).toEqual([{ code: "database_unavailable", where: "ayra_game_sync", count: 1 }]);
    expect(find(m, "ayra_space_fence/records", "academy-progress")).toBeDefined();
  });

  it("a record that opens but whose content does not (WebKit and old Blobs) is unreadable, by name; the others are read", async () => {
    await fill(A);
    await raw(`ayra:${A}:ayra_attachments_v1`, undefined, null, "attachments", (s) => s.put({ id: "att-2", originalBlob: new Error("gone") }));
    const m = await capture();
    expect(find(m, "ayra_attachments_v1/attachments", "att-2")).toMatchObject({ state: "unreadable", hash: null });
    expect(find(m, "ayra_attachments_v1/attachments", "att-1")?.state).toBe("ok");
    expect(m).toMatchObject({ stable: true, complete: false });
  });
});

describe("one real moment", () => {
  /** Runs `change` when the n-th pass begins (a pass starts by asking for the storage). */
  const duringPass = (n: number, change: () => void) => { let pass = 0; return () => { if (++pass === n) change(); return localStorage; }; };

  it("a change between two passes is caught and read again", async () => {
    put(A, "ayra_demo_v1", '{"xp":1}');
    const m = await capture(SA, { storage: duringPass(2, () => put(A, "ayra_demo_v1", '{"xp":2}')) });
    expect(m.stable).toBe(true);
    expect(m.id).toBe((await capture()).id);
  });

  it("content that never settles: a bounded number of passes, stable false, not complete", async () => {
    let n = 0;
    const m = await capture(SA, { maxPasses: 3, storage: () => { put(A, "ayra_demo_v1", `{"xp":${++n}}`); return localStorage; } });
    expect(n).toBe(3);
    expect(m).toMatchObject({ stable: false, complete: false });
  });

  it("sign-out, another account or a new sign-in of the same one during the capture: no manifest at all", async () => {
    await fill(A);
    for (const next of [{ space: "guest" }, { space: SB }, { authGeneration: 2 }, { dataEpoch: "7" }]) {
      let owner = ownerOf(SA);
      const r = await captureDeviceManifest(options(SA, { owner: () => owner, storage: duringPass(2, () => { owner = { ...owner, ...next }; }) }));
      expect(r).toEqual({ kind: "refused", reason: "owner_changed" });
    }
  });

  it("can be cancelled; refuses a space that is not one; needs a secure context", async () => {
    const abort = new AbortController();
    expect(await captureDeviceManifest(options(SA, { signal: abort.signal, storage: () => { abort.abort(); return localStorage; } }))).toEqual({ kind: "refused", reason: "aborted" });
    for (const space of ["", "account:", "account:../x", A, "Guest"]) expect(await captureDeviceManifest(options(space))).toEqual({ kind: "refused", reason: "invalid_space" });
    vi.stubGlobal("crypto", {});
    expect(await captureDeviceManifest(options(SA))).toEqual({ kind: "refused", reason: "digest_unavailable" });
  });
});

describe("the source list follows the product", () => {
  it("every classified database and store has a reader, and no reader is unclassified", () => {
    expect(DATABASES.map((d) => d.name).sort()).toEqual(Object.keys(DATABASE_CONTRACTS).sort());
    for (const d of DATABASES) expect(Object.keys(d.stores).sort()).toEqual(Object.keys(DATABASE_CONTRACTS[d.name]).sort());
    expect(Object.keys(DATABASES.find((d) => d.name === "ayra_sync_v1")!.stores).sort()).toEqual([...ALL_STORES].sort());
  });
  it("versions are the ones the product creates", async () => {
    await fill(A);
    const real = new Map((await idb.databases()).map((d) => [d.name!.replace(`ayra:${A}:`, ""), d.version]));
    for (const d of DATABASES) expect([d.name, real.get(d.name)]).toEqual([d.name, d.version]);
    expect(SCHEMA_VERSIONS.ayra_journal_v1).toBe(CURRENT_JOURNAL_SCHEMA_VERSION);
    for (const key of Object.keys(JSON_KEYS)) expect(localKeyContract(key)?.owner).toBe("space");
  });
  it("classifies keys, databases and record names", () => {
    const a = parseSpace(SA)!, guest = parseSpace("guest")!;
    expect(classifyLocalKey(`ayra:${A}:ayra_demo_v1`, a)).toMatchObject({ kind: "own", name: "ayra_demo_v1" });
    expect(classifyLocalKey(`ayra:${A}:a:b`, a)).toEqual({ kind: "own", name: "a:b", contract: null });
    expect([classifyLocalKey("ayra_demo_v1", a).kind, classifyLocalKey(`ayra:${B}:ayra_demo_v1`, a).kind, classifyLocalKey(`ayra:${A}:x`, guest).kind]).toEqual(["other_space", "other_space", "other_space"]);
    expect(["ayra_attachments_v1", `ayra:${A}:ayra_attachments_v1`, `ayra:${B}:ayra_attachments_v1`, `ayra:${A}:new`, "ayra-new", "firebase"].map((n) => classifyDatabase(n, a)))
      .toEqual(["other_space", "known", "other_space", "unclassified", "unclassified", "foreign"]);
    expect([recordName(SA, a), recordName([SA, "EURUSD"], a), recordName(7, a), recordName(["p", A, "5", "journal", "t1"], a)]).toEqual(["", "EURUSD", "[7]", '["p","5","journal","t1"]']);
  });
  it("SM-004: different record keys never share a name", () => {
    const a = parseSpace(SA)!, bytes = (...b: number[]) => new Uint8Array(b).buffer;
    const keys: IDBValidKey[] = [SA, [SA, ""], [SA, bytes(0, 0)], [SA, bytes(0)], [SA, bytes(1)], new Date(0), new Date(1), 0, 7, "7", "[7]", Infinity, -Infinity, [SA, [7]], [SA, 7, 8], [SA, [7, 8]],
      ["p", A, "x"], ["p", "x", A], [SA, SA], '{"date":0}', [[]]];
    const names = keys.map((k) => recordName(k, a));
    expect(new Set(names).size).toBe(keys.length);
    expect([recordName([SA, bytes(1, 255)], a), recordName(new Date(5), a), recordName("att_1", a)]).toEqual(['[{"bytes":"01ff"}]', '[{"date":5}]', "att_1"]);
  });
});
