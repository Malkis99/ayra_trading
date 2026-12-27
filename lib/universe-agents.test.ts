import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

type Agent = { id: string; name: string; boss: number | null; with: number[]; role: string; limit: string };

let agents: Agent[] = [];

beforeAll(async () => {
  vi.stubGlobal("location", { search: "" });
  agents = (await import(/* @vite-ignore */ join(process.cwd(), "public/universe-scene/data.js"))).AGENTS;
  vi.unstubAllGlobals();
});

describe("employees of the universe scene follow organization V3", () => {
  it("shows the approved names under the approved numbers", () => {
    expect(agents.map((a) => [a.id, a.name])).toEqual([
      ["AYRA-000", "AYRA CORE"],
      ["AYRA-001", "AYRA SENTINEL"],
      ["AYRA-002", "AYRA ORACLE"],
      ["AYRA-003", "AYRA CODING"],
      ["AYRA-004", "AYRA OPERATIONS"],
      ["AYRA-005", "AYRA ASSISTANT"],
    ]);
  });

  it("names the right superior and only real colleagues", () => {
    const boss = Object.fromEntries(agents.map((a) => [a.name, a.boss === null ? "OWNER" : agents[a.boss].name]));
    expect(boss).toEqual({
      "AYRA CORE": "OWNER",
      "AYRA SENTINEL": "AYRA CORE",
      "AYRA ORACLE": "AYRA CORE",
      "AYRA CODING": "AYRA SENTINEL",
      "AYRA OPERATIONS": "AYRA SENTINEL",
      "AYRA ASSISTANT": "OWNER",
    });
    agents.forEach((a, i) => a.with.forEach((n) => {
      expect(agents[n]).toBeDefined();
      expect(n).not.toBe(i);
    }));
  });

  it("does not mention former names", () => {
    const text = readFileSync(join(process.cwd(), "public/universe-scene/data.js"), "utf8");
    expect(text).not.toMatch(/AYRA (CLAUDE|GEMINI)|OPRATIONS|Assistent/);
  });
});
