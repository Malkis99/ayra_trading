import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
// @ts-expect-error a plain .mjs module (the pilot runs with node directly)
import { migrationFiles, parseRollbackTo, planRollback, runRollback } from "./lib.mjs";

// Q4.7 hosted pilot — rollback needs an explicit --to, and the whole plan is checked before any .down file runs
const REPO_MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");
const FILES: string[] = migrationFiles(REPO_MIGRATIONS);
const hasRepoDown = (f: string) => existsSync(path.join(REPO_MIGRATIONS, f));
// what the pilot has applied: 0001…0024 (later migrations, such as 0026, exist in the repository but not there)
const PILOT_APPLIED = FILES.filter((f) => f.slice(0, 4) <= "0024");
const PILOT = "pilotpilotpilotpilot";

/** A database that only records what it is asked: the applied list, then every statement. */
function recorder(applied: string[], failOn: string | null = null) {
  const queries: string[] = [];
  const query = async (sql: string) => {
    queries.push(sql);
    if (sql.startsWith("SELECT name FROM public.ayra_pilot_migrations")) return { rows: applied.map((name) => ({ name })) };
    if (failOn && sql === `down:${failOn}`) throw Object.assign(new Error("boom"), { code: "XX000" });
    return { rows: [] };
  };
  return { query, queries, readDown: (f: string) => `down:${f}` };
}
const isDown = (q: string) => q.startsWith("down:");
const isUnmark = (q: string) => q.startsWith("DELETE FROM public.ayra_pilot_migrations");

describe("parseRollbackTo — --to is required and must name a migration of this repository", () => {
  it("the repository has the migrations the cases below rely on", () => {
    expect(FILES).toContain("0024_account_deletion_reauth.sql");
    expect(FILES).toContain("0013_market_release_checks.sql");
    expect(hasRepoDown("0013_market_release_checks.down.sql")).toBe(false);
  });

  it.each([
    ["missing", ["rollback", "--target", PILOT, "--confirm", PILOT]],
    ["no value at the end", ["rollback", "--confirm", PILOT, "--to"]],
    ["the next flag instead of a value", ["rollback", "--to", "--confirm", PILOT]],
  ])("refused: %s", (_c, argv) => {
    const r = parseRollbackTo(argv, FILES);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/--to NNNN/);
  });

  it.each([
    ["not digits", "abcd", /4 digits/],
    ["3 digits", "024", /4 digits/],
    ["5 digits", "00240", /4 digits/],
    ["a file name", "0024_account_deletion_reauth.sql", /4 digits/],
    ["0000", "0000", /4 digits/],
    ["an empty value", "", /4 digits/],
    ["a number with no migration (gap)", "0006", /no migration 0006/],
    ["after the newest", "9999", /no migration 9999/],
  ])("refused: %s", (_c, value, why) => {
    const r = parseRollbackTo(["rollback", "--to", value], FILES);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(why);
  });

  it("refused: given twice, or as --to=NNNN", () => {
    expect(parseRollbackTo(["rollback", "--to", "0024", "--to", "0001"], FILES).ok).toBe(false);
    expect(parseRollbackTo(["rollback", "--to=0024"], FILES).ok).toBe(false);
  });

  it("accepted: a migration of this repository", () => {
    expect(parseRollbackTo(["rollback", "--target", PILOT, "--to", "0024", "--confirm", PILOT], FILES)).toEqual({ ok: true, to: "0024" });
    expect(parseRollbackTo(["rollback", "--to", "0001"], FILES)).toEqual({ ok: true, to: "0001" });
  });
});

describe("planRollback — the whole plan, or nothing", () => {
  const applied = PILOT_APPLIED;

  it("--to 0024 rolls back 0024 only", () => {
    const p = planRollback({ to: "0024", applied, files: FILES, hasDown: hasRepoDown });
    expect(p.ok).toBe(true);
    expect(p.steps.map((s: { name: string }) => s.name)).toEqual(["0024_account_deletion_reauth.sql"]);
  });

  it("--to 0023: newest first, then 0023", () => {
    const p = planRollback({ to: "0023", applied, files: FILES, hasDown: hasRepoDown });
    expect(p.steps.map((s: { down: string }) => s.down)).toEqual(["0024_account_deletion_reauth.down.sql", "0023_account_deletion.down.sql"]);
  });

  it("--to 0001 (the old default) is refused as a whole: 0011–0013 have no .down file", () => {
    const p = planRollback({ to: "0001", applied, files: FILES, hasDown: hasRepoDown });
    expect(p.ok).toBe(false);
    expect(p.reason).toMatch(/no \.down file: .*0013.*0012.*0011/);
    expect(p.steps).toEqual([]);
  });

  it("refused: --to not applied to the project", () => {
    const p = planRollback({ to: "0024", applied: applied.filter((f: string) => !f.startsWith("0024")), files: FILES, hasDown: hasRepoDown });
    expect(p.ok).toBe(false);
    expect(p.reason).toMatch(/not applied/);
  });

  it("refused: an applied migration this repository does not have", () => {
    const p = planRollback({ to: "0024", applied: [...applied, "0025_from_another_branch.sql"], files: FILES, hasDown: () => true });
    expect(p.ok).toBe(false);
    expect(p.reason).toMatch(/not in this repository: 0025_from_another_branch\.sql/);
  });
});

describe("runRollback — nothing runs when the plan is refused", () => {
  it("a refused plan: only the applied list is read; no .down file, no change to the list", async () => {
    const db = recorder(PILOT_APPLIED);
    const r = await runRollback({ query: db.query, to: "0001", files: FILES, hasDown: hasRepoDown, readDown: db.readDown });
    expect(r.ok).toBe(false);
    expect(r.done).toEqual([]);
    expect(db.queries).toHaveLength(1);
    expect(db.queries[0]).toMatch(/^SELECT name FROM public\.ayra_pilot_migrations/);
  });

  it("a .down file missing in the middle: nothing runs (before: the newer ones ran, then it stopped half-way)", async () => {
    const db = recorder(PILOT_APPLIED);
    const r = await runRollback({ query: db.query, to: "0022", files: FILES, hasDown: (f: string) => f !== "0023_account_deletion.down.sql", readDown: db.readDown });
    expect(r.ok).toBe(false);
    expect(db.queries.filter(isDown)).toEqual([]);
    expect(db.queries.filter(isUnmark)).toEqual([]);
  });

  it("a valid plan: each .down newest first, each unmarked after it ran", async () => {
    const db = recorder(PILOT_APPLIED);
    const r = await runRollback({ query: db.query, to: "0023", files: FILES, hasDown: hasRepoDown, readDown: db.readDown });
    expect(r.ok).toBe(true);
    expect(r.done).toEqual(["0024_account_deletion_reauth.sql", "0023_account_deletion.sql"]);
    expect(db.queries.slice(1)).toEqual([
      "down:0024_account_deletion_reauth.down.sql",
      "DELETE FROM public.ayra_pilot_migrations WHERE name = $1",
      "down:0023_account_deletion.down.sql",
      "DELETE FROM public.ayra_pilot_migrations WHERE name = $1",
    ]);
  });

  it("a .down file that fails: stops there, it stays marked applied, older ones do not run", async () => {
    const db = recorder(PILOT_APPLIED, "0023_account_deletion.down.sql");
    const r = await runRollback({ query: db.query, to: "0022", files: FILES, hasDown: hasRepoDown, readDown: db.readDown });
    expect(r.ok).toBe(false);
    expect(r.done).toEqual(["0024_account_deletion_reauth.sql"]);
    expect(r.failed).toMatchObject({ name: "0023_account_deletion.sql", code: "XX000" });
    expect(db.queries.filter(isDown)).toEqual(["down:0024_account_deletion_reauth.down.sql", "down:0023_account_deletion.down.sql"]);
    expect(db.queries.filter(isUnmark)).toHaveLength(1);
  });
});

describe("the real CLI: a bad --to is refused before the settings, the network or a database", () => {
  // run from an empty folder: no .env.pilot.local there, so a run that got past the --to check stops at the settings
  // (exit 2, «not found») — never at the network. A refusal about --to proves the check came first.
  const pilot = path.resolve(__dirname, "pilot.mjs");
  const loader = pathToFileURL(path.resolve(__dirname, "ts-resolve.mjs")).href;
  const cli = (args: string[]) => {
    const cwd = mkdtempSync(path.join(tmpdir(), "ayra-rollback-"));
    try {
      const r = spawnSync(process.execPath, ["--import", loader, pilot, "rollback", ...args], { cwd, encoding: "utf8", timeout: 60_000 });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr, wrote: readdirSync(cwd) };
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  };

  it.each([
    ["no --to", []],
    ["--to without a value", ["--to"]],
    ["--to abc", ["--to", "abc"]],
    ["--to 0006 (no such migration)", ["--to", "0006"]],
    ["--to twice", ["--to", "0024", "--to", "0001"]],
  ])("%s: REFUSED (exit 2), nothing written, the settings never read", (_c, extra) => {
    const r = cli(["--target", PILOT, "--confirm", PILOT, ...extra]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/^REFUSED .*(--to|rollback takes)/m);
    expect(r.stderr).not.toMatch(/not found/);
    expect(r.stdout).toBe("");
    expect(r.wrote).toEqual([]);
  }, 60_000);

  it("--to 0024: the --to check passes; the next guard (no settings in this folder) refuses — no network, nothing written", () => {
    const r = cli(["--target", PILOT, "--confirm", PILOT, "--to", "0024"]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/^REFUSED \.env\.pilot\.local not found/m);
    expect(r.stdout).toBe("");
    expect(r.wrote).toEqual([]);
  }, 60_000);
});
