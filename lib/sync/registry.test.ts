import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { DOMAIN_CONTRACTS, GAME_FIELD_CONTRACTS, PROFILE_FIELD_CONTRACTS, JOURNAL_FIELD_CONTRACTS, gameFieldContract, isSyncDomain } from "./registry";
import { DATABASE_CONTRACTS, FENCED_RECORD_CONTRACTS, localKeyContract, databaseStoreContract } from "./storage-registry";
import { ALL_STORES } from "./local/schema";
import { DEVICE_KEYS } from "@/lib/storage/device-keys";
function interfaceFields(file: string, name: string): string[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const declaration = source.statements.find((s): s is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(s) && s.name.text === name);
  if (!declaration) throw new Error(`Missing interface ${name}`);
  return declaration.members.map((m) => m.name?.getText(source) ?? "").sort();
}
describe("SYNC-01 registry coverage and authority", () => {
  it("covers exactly actual GameState, nested ProfileState and JournalSnapshot fields", () => {
    expect(Object.keys(GAME_FIELD_CONTRACTS).sort()).toEqual(interfaceFields("lib/game.ts", "GameState"));
    expect(Object.keys(PROFILE_FIELD_CONTRACTS).sort()).toEqual(interfaceFields("lib/game.ts", "ProfileState"));
    expect(Object.keys(JOURNAL_FIELD_CONTRACTS).sort()).toEqual(interfaceFields("lib/journal/types.ts", "JournalSnapshot"));
    const csv = fs.readFileSync("docs/automatic-cross-device-sync-fields.csv", "utf8");
    const fields = Array.from(csv.matchAll(/^"GameState\.([^"]+)"/gm), (m) => m[1]).sort();
    expect(fields).toEqual(Object.keys(GAME_FIELD_CONTRACTS).sort());
  });
  it("does not route balances, consent, entitlement or local technical fields through generic profile edits", () => {
    expect(GAME_FIELD_CONTRACTS.xp).toEqual({ domain: "economy", policy: "server-projection" });
    expect(GAME_FIELD_CONTRACTS.plan.domain).toBe("entitlements");
    expect(GAME_FIELD_CONTRACTS.aiConsent.policy).toBe("evidence");
    expect(PROFILE_FIELD_CONTRACTS.minorMode.policy).toBe("server-projection");
    expect(GAME_FIELD_CONTRACTS.rev.domain).toBe("device");
    expect(GAME_FIELD_CONTRACTS.itemsEquippedCount.policy).toBe("evidence");
    expect(DOMAIN_CONTRACTS.economy.write).toBe("reward-intent");
    expect(Object.isFrozen(GAME_FIELD_CONTRACTS)).toBe(true);
  });
  it.each(["GameState.unknown", "GameState.profile.coins", "GameState.__proto__", "coins", "GameState.constructor"])("fails closed for unknown path %s", (name) => expect(gameFieldContract(name)).toBeNull());
  it("never treats inherited domain properties as registered", () => {
    expect(isSyncDomain("__proto__")).toBe(false); expect(isSyncDomain("toString")).toBe(false);
  });
  it("keeps auth/device/deletion/registration metadata out of generic uploads", () => {
    for (const key of DEVICE_KEYS) expect(localKeyContract(key)?.handling).toBe("private-never-upload");
    for (const key of ["ayra_registration_draft", "ayra_account_deleted:uid", "ayra_account_deletion:uid"]) expect(localKeyContract(key)?.handling).toBe("private-never-upload");
    expect(localKeyContract("ayra_demo_v1")?.handling).toBe("split-by-field");
    expect(localKeyContract("ayra_sync_outbox")?.handling).toBe("transport-only");
    expect(localKeyContract("ayra_unclassified_new_feature")).toBeNull();
    expect(localKeyContract("sb-project-auth-token")).toBeNull();
    expect(localKeyContract("__proto__")).toBeNull();
  });
  it("does not serialize shared databases or safety metadata as user progress", () => {
    expect(DATABASE_CONTRACTS.ayra_space_fence.spaces.handling).toBe("transport-only");
    expect(DATABASE_CONTRACTS.ayra_space_fence.records.handling).toBe("split-by-field");
    expect(FENCED_RECORD_CONTRACTS["academy-progress"].domain).toBe("academy");
    expect(DATABASE_CONTRACTS.ayra_game_sync.commits.handling).toBe("transport-only");
    // SYNC-04: every store of the local sync database is classified, and only those
    expect(Object.keys(DATABASE_CONTRACTS.ayra_sync_v1).sort()).toEqual([...ALL_STORES].sort());
    for (const store of ALL_STORES) expect(databaseStoreContract("ayra_sync_v1", store)).toMatchObject({ handling: "transport-only", owner: "space-record" });
    expect(databaseStoreContract("ayra_sync_v1", "unknown")).toBeNull();
  });
  it("rejects unknown databases/stores and requires a known fenced record", () => {
    expect(databaseStoreContract("__proto__", "records")).toBeNull();
    expect(databaseStoreContract("ayra_space_fence", "__proto__")).toBeNull();
    expect(databaseStoreContract("ayra_space_fence", "records")).toBeNull();
    expect(databaseStoreContract("ayra_space_fence", "records", "unknown-new-feature")).toBeNull();
    expect(databaseStoreContract("ayra_space_fence", "records", "academy-progress")?.domain).toBe("academy");
    expect(databaseStoreContract("ayra_attachments_v1", "attachments")?.domain).toBe("journal");
  });
  it("classifies literal AppStorage keys and named storage constants in production source", () => {
    const unknown = new Set<string>();
    const nonStorage = new Set(["ayra_economy"]); // token claim, not a persisted key
    const visitFile = (file: string) => {
      const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const check = (s: string) => { if (s.startsWith("ayra_") && !nonStorage.has(s) && !localKeyContract(s)) unknown.add(`${file}:${s}`); };
      const walk = (n: ts.Node) => {
        if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && /(?:^|_)KEY$/.test(n.name.text) && n.initializer && ts.isStringLiteral(n.initializer)) check(n.initializer.text);
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.expression.getText(source) === "AppStorage" && ["getItem", "setItem", "removeItem", "guardedSetItem"].includes(n.expression.name.text) && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) check(n.arguments[0].text);
        ts.forEachChild(n, walk);
      }; walk(source);
    };
    const walk = (root: string) => { for (const e of fs.readdirSync(root, { withFileTypes: true })) { const f = path.join(root, e.name); if (e.isDirectory()) walk(f); else if (/\.tsx?$/.test(f) && !/\.test(?:-helper)?\./.test(f)) visitFile(f); } };
    ["app", "components", "lib"].forEach(walk);
    expect([...unknown].sort()).toEqual([]);
  });
  it("importing all contracts performs no browser storage, database or network access", async () => {
    vi.resetModules();
    const get = vi.spyOn(Storage.prototype, "getItem"), set = vi.spyOn(Storage.prototype, "setItem"), remove = vi.spyOn(Storage.prototype, "removeItem");
    const open = vi.fn(), fetch = vi.fn();
    vi.stubGlobal("indexedDB", { open }); vi.stubGlobal("fetch", fetch);
    try {
      await import("./registry"); await import("./storage-registry"); await import("./commands"); await import("./readiness");
      expect(get).not.toHaveBeenCalled(); expect(set).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
    } finally { get.mockRestore(); set.mockRestore(); remove.mockRestore(); vi.unstubAllGlobals(); }
  });
});
