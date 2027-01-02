// @vitest-environment node
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deploymentSystems, migrationPlan } from "./deployment-plan";
import { readProjectPlan } from "./project-plan";

describe("admin deployment and project plan", () => {
  it("covers every active forward SQL migration and distinguishes deferred files and conflicting numbers", () => {
    const files = readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter(name => name.endsWith(".sql") && !name.endsWith(".down.sql"));
    for (const file of files) expect(migrationPlan.some(entry => entry.file === `supabase/migrations/${file}`), file).toBe(true);
    expect(migrationPlan.find(entry => entry.id === "0031–0033")).toMatchObject({ snapshot: "deferred", file: null });
    expect(migrationPlan.find(entry => entry.id === "review/0014")?.file).not.toBe(migrationPlan.find(entry => entry.id === "0014")?.file);
    expect(migrationPlan.filter(entry => entry.group === "launch").map(entry => entry.id)).toEqual(["0036", "0037", "0038", "0039", "0040", "0041", "0042", "0043"]);
  });
  it("reports configuration presence without returning secret values or implying successful operation", () => {
    const systems = deploymentSystems({ SUPABASE_SERVICE_ROLE_KEY: "private-secret", MARKET_FEEDS_SECRET: "collector-secret", CREEM_TEST_ENABLED: "1", VERCEL_ENV: "production", AYRA_UNIVERSE_ADMIN_ENABLED: "1" }, true);
    expect(systems.find(item => item.id === "service")?.state).toBe("configured");
    expect(systems.find(item => item.id === "creemTest")?.state).toBe("disabled");
    expect(systems.find(item => item.id === "payments")?.state).toBe("planned");
    expect(JSON.stringify(systems)).not.toMatch(/private-secret|collector-secret/);
  });
  it("includes remaining corporate stages and explicit dated sources alongside the product plan", () => {
    const plan = readProjectPlan();
    expect(plan.site).toHaveLength(35);
    expect(plan.corporate.remaining).toHaveLength(41);
    expect(plan.corporate.deferred).toHaveLength(3);
    expect(plan.corporate.sourceUpdated).toBe("2026-12-29");
    expect(plan.corporate.remaining.every(item => item.status !== "готово")).toBe(true);
  });
});
