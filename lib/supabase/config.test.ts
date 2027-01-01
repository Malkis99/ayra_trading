import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isE2EMockEnabled } from "./config";

const tracked = [
  "AYRA_E2E_AUTH_MOCK",
  "NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK",
  "NEXT_PUBLIC_AYRA_E2E_ISOLATED_BUILD",
  "AYRA_E2E_ISOLATED_BUILD",
  "NODE_ENV",
  "VERCEL_ENV",
  "CI",
];

function snapshot() {
  const s: Record<string, string | undefined> = {};
  for (const key of tracked) s[key] = process.env[key];
  return s;
}

function restore(s: Record<string, string | undefined>) {
  for (const key of tracked) {
    if (s[key] === undefined) delete process.env[key];
    else process.env[key] = s[key];
  }
}

function setEnv(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function switcher(on: boolean) {
  (globalThis.window as unknown as { __AYRA_E2E_AUTH_MOCK__?: boolean }).__AYRA_E2E_AUTH_MOCK__ = on;
}

function hideWindow() {
  vi.stubGlobal("window", undefined);
}

const originalEnv = snapshot();

beforeEach(() => {
  setEnv({
    AYRA_E2E_AUTH_MOCK: undefined,
    NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: undefined,
    NEXT_PUBLIC_AYRA_E2E_ISOLATED_BUILD: undefined,
    AYRA_E2E_ISOLATED_BUILD: undefined,
    NODE_ENV: "development",
    VERCEL_ENV: undefined,
    CI: undefined,
  });
  delete (globalThis.window as unknown as { __AYRA_E2E_AUTH_MOCK__?: boolean }).__AYRA_E2E_AUTH_MOCK__;
});

afterEach(() => {
  vi.unstubAllGlobals();
  restore(originalEnv);
  delete (globalThis.window as unknown as { __AYRA_E2E_AUTH_MOCK__?: boolean }).__AYRA_E2E_AUTH_MOCK__;
});

describe("E2E auth mock strict agreement: dev (MA-001)", () => {
  it("dev: both flags empty -> disabled", () => {
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: empty string flags -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "" });
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: unknown value '2' -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "2", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "2" });
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: 'on' is not an accepted value -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "on", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "on" });
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: one unknown value disables even if the other is '1'", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "on" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: server flag '1' only, client empty -> conflict disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: client flag '1' only, server empty -> conflict disabled", () => {
    setEnv({ NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: both flags '1' vs '0' -> explicit conflict disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "0" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: client switcher alone -> disabled", () => {
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: both flags '1', client switcher absent -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: both flags '1', client switcher off -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(false);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("dev: both flags '1', client switcher on -> enabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("dev: both flags 'true', client switcher on -> enabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "true", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "true" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("dev: flags '1' and 'true' are both on -> enabled with switcher", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "true" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("preview deployment: strict agreement still applies", () => {
    setEnv({ VERCEL_ENV: "preview", AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(false);
    expect(isE2EMockEnabled()).toBe(false);
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });
});

describe("E2E auth mock strict agreement: production (MA-001)", () => {
  beforeEach(() => {
    setEnv({ NODE_ENV: "production", VERCEL_ENV: "production" });
  });

  it("production: flags '1' and switcher on -> explicitly rejected", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("production: CI=true does not bypass the rejection", () => {
    setEnv({ CI: "1", AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("production: flags 'true' and switcher on -> rejected", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "true", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "true" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("production: only server flag set -> rejected even if client switcher looks on", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "0" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("production: flags empty -> disabled", () => {
    expect(isE2EMockEnabled()).toBe(false);
  });
});

describe("E2E auth mock strict agreement: test harness compatibility (MA-001)", () => {
  beforeEach(() => {
    setEnv({ NODE_ENV: "test" });
  });

  it("test harness: legacy single server flag still enables mock", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1" });
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("test harness: legacy client switcher still enables mock", () => {
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("test harness: unknown flag value -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "on" });
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("test harness: explicit on/off flag conflict -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "0" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("test harness: explicit switcher off conflicts with enabled flags -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(false);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("test harness: production environment still rejects mock", () => {
    setEnv({ VERCEL_ENV: "production", AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("test harness: explicit server off '0' disables mock even with switcher on", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "0" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("test harness: explicit client off 'false' disables mock even with switcher on", () => {
    setEnv({ NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "false" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("test harness server-side: server flag '1' enables mock", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1" });
    hideWindow();
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("test harness server-side: client flag '1' enables mock", () => {
    setEnv({ NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    hideWindow();
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("test harness server-side: empty flags disable mock", () => {
    hideWindow();
    expect(isE2EMockEnabled()).toBe(false);
  });
});

describe("E2E auth mock strict agreement: server-side (MA-001)", () => {
  it("dev server-side: both flags '1' -> enabled", () => {
    hideWindow();
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("dev server-side: both flags 'true' -> enabled", () => {
    hideWindow();
    setEnv({ AYRA_E2E_AUTH_MOCK: "true", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "true" });
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("dev server-side: only one flag -> disabled", () => {
    hideWindow();
    setEnv({ AYRA_E2E_AUTH_MOCK: "1" });
    expect(isE2EMockEnabled()).toBe(false);
  });
});

describe("E2E auth mock strict agreement: isolated build (MA-001)", () => {
  beforeEach(() => {
    setEnv({ NEXT_PUBLIC_AYRA_E2E_ISOLATED_BUILD: "1" });
  });

  it("isolated build: server flag only and switcher on -> enabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("isolated build: client flag only and switcher on -> enabled", () => {
    setEnv({ NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("isolated build: both flags and switcher on -> enabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("isolated build: both flags and switcher off -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(false);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("isolated build: no flags even with switcher on -> disabled", () => {
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("isolated build: conflicting flags and switcher on -> disabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "0" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("isolated build server-side: server flag only -> enabled", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1" });
    hideWindow();
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("isolated build server-side: client flag only -> enabled", () => {
    setEnv({ NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    hideWindow();
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("isolated build server-side: no flags -> disabled", () => {
    hideWindow();
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("isolated build in production is allowed when marker is set", () => {
    setEnv({
      NODE_ENV: "production",
      VERCEL_ENV: undefined,
      AYRA_E2E_AUTH_MOCK: "1",
      NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1",
    });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(true);
  });

  it("isolated build in Vercel production is still rejected", () => {
    setEnv({
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      AYRA_E2E_AUTH_MOCK: "1",
      NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1",
    });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("isolated marker other than '1' does not isolate a production build", () => {
    setEnv({
      NODE_ENV: "production",
      VERCEL_ENV: undefined,
      NEXT_PUBLIC_AYRA_E2E_ISOLATED_BUILD: "true",
      AYRA_E2E_AUTH_MOCK: "1",
      NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1",
    });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });
});

describe("E2E auth mock strict agreement: non-Vercel production (MA-001)", () => {
  beforeEach(() => {
    setEnv({ NODE_ENV: "production", VERCEL_ENV: undefined });
  });

  it("non-Vercel production with CI does not enable mock", () => {
    setEnv({ CI: "1", AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("non-Vercel production: both flags '1' -> rejected", () => {
    setEnv({ AYRA_E2E_AUTH_MOCK: "1", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("non-Vercel production: client switcher on alone does not enable mock", () => {
    setEnv({ NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "1" });
    switcher(true);
    expect(isE2EMockEnabled()).toBe(false);
  });

  it("non-Vercel production: empty flags -> disabled", () => {
    expect(isE2EMockEnabled()).toBe(false);
  });
});

describe("Build check: production rejects the auth mock (MA-001)", () => {
  function loadBuildConfig(overrides: Record<string, string | undefined>) {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
    const configUrl = pathToFileURL(path.resolve("next.config.mjs")).href;
    const script = `
      try {
        const mod = await import(${JSON.stringify(configUrl)});
        const env = mod.default.env;
        console.log(
          "ALLOWED " +
          Boolean(env.AYRA_E2E_AUTH_MOCK) + " " +
          Boolean(env.NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK) + " " +
          Boolean(env.NEXT_PUBLIC_AYRA_E2E_ISOLATED_BUILD)
        );
      } catch (error) {
        console.log("REJECTED " + error.message);
      }
    `;
    return spawnSync(process.execPath, ["--input-type=module", "-e", script], { env, encoding: "utf8" });
  }

  it("production build with server flag is rejected even in CI", () => {
    const result = loadBuildConfig({ VERCEL_ENV: "production", CI: "1", AYRA_E2E_AUTH_MOCK: "1" });
    expect(result.stdout).toContain("REJECTED AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
  });

  it("production build with public flag only is rejected", () => {
    const result = loadBuildConfig({ VERCEL_ENV: "production", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "true" });
    expect(result.stdout).toContain("REJECTED AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
  });

  it("CI alone without the isolated marker is not a real production build and does not expose mock flags", () => {
    const result = loadBuildConfig({ VERCEL_ENV: undefined, NODE_ENV: "development", CI: "true", AYRA_E2E_AUTH_MOCK: "1" });
    expect(result.stdout).toContain("ALLOWED false false false");
  });

  it("non-Vercel production build (NODE_ENV=production) with flag is rejected even in CI", () => {
    const result = loadBuildConfig({ VERCEL_ENV: undefined, NODE_ENV: "production", CI: "1", AYRA_E2E_AUTH_MOCK: "1" });
    expect(result.stdout).toContain("REJECTED AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
  });

  it("non-Vercel production build with public flag only is rejected", () => {
    const result = loadBuildConfig({ VERCEL_ENV: undefined, NODE_ENV: "production", NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "true" });
    expect(result.stdout).toContain("REJECTED AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
  });

  it("non-Vercel production build with CI but without explicit isolated marker is rejected", () => {
    const result = loadBuildConfig({ VERCEL_ENV: undefined, NODE_ENV: "production", CI: "1", AYRA_E2E_AUTH_MOCK: "1" });
    expect(result.stdout).toContain("REJECTED AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
  });

  it("isolated build with explicit marker and server flag only is allowed, client flag not invented", () => {
    const result = loadBuildConfig({
      VERCEL_ENV: undefined,
      NODE_ENV: "production",
      CI: "true",
      AYRA_E2E_ISOLATED_BUILD: "1",
      AYRA_E2E_AUTH_MOCK: "1",
    });
    expect(result.stdout).toContain("ALLOWED true false true");
  });

  it("isolated build with explicit marker and both flags is allowed", () => {
    const result = loadBuildConfig({
      VERCEL_ENV: undefined,
      NODE_ENV: "production",
      CI: "true",
      AYRA_E2E_ISOLATED_BUILD: "1",
      AYRA_E2E_AUTH_MOCK: "1",
      NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "true",
    });
    expect(result.stdout).toContain("ALLOWED true true true");
  });

  it("isolated build with conflicting flags exposes no mock flags", () => {
    const result = loadBuildConfig({
      VERCEL_ENV: undefined,
      NODE_ENV: "production",
      CI: "true",
      AYRA_E2E_ISOLATED_BUILD: "1",
      AYRA_E2E_AUTH_MOCK: "1",
      NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: "0",
    });
    expect(result.stdout).toContain("ALLOWED false false false");
  });

  it("Vercel production build rejects the mock even with the isolated marker", () => {
    const result = loadBuildConfig({
      VERCEL_ENV: "production",
      CI: "true",
      AYRA_E2E_ISOLATED_BUILD: "1",
      AYRA_E2E_AUTH_MOCK: "1",
    });
    expect(result.stdout).toContain("REJECTED AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
  });
});
