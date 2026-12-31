import { readFileSync } from "node:fs";

const movedTopics = JSON.parse(readFileSync(new URL("./content/academy/moved-topics.json", import.meta.url), "utf8"));

const isMockFlagOn = (value) => value === "1" || value === "true";
const isMockFlagOff = (value) => value === "0" || value === "false";
const serverMockFlag = process.env.AYRA_E2E_AUTH_MOCK;
const clientMockFlag = process.env.NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK;
const isValidMockFlag = (value) => value === undefined || value === "" || isMockFlagOn(value) || isMockFlagOff(value);
const conflictingMockFlags =
  (isMockFlagOn(serverMockFlag) && isMockFlagOff(clientMockFlag)) ||
  (isMockFlagOn(clientMockFlag) && isMockFlagOff(serverMockFlag));
// Isolated builds are identified by an explicit flag only; CI alone never implies isolation.
const isIsolatedBuild = process.env.AYRA_E2E_ISOLATED_BUILD === "1";
// Any NODE_ENV=production build is a real production build unless the isolated harness opted in explicitly.
const isRealProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
const mockRequested = isMockFlagOn(serverMockFlag) || isMockFlagOn(clientMockFlag);

/** @type {import('next').NextConfig} */
// Vercel production is always real production: no isolated build ever overrides it.
if (mockRequested && process.env.VERCEL_ENV === "production") {
  throw new Error("AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
}
// Any other NODE_ENV=production host is real production unless the isolated harness opted in explicitly.
if (mockRequested && process.env.NODE_ENV === "production" && !isIsolatedBuild) {
  throw new Error("AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
}

// Isolated builds pass through the requested flags exactly as configured: the second flag is never invented.
// The explicit isolated marker is always exposed so the runtime check can detect an isolated build.
const isolatedMockEnv =
  isIsolatedBuild && mockRequested && isValidMockFlag(serverMockFlag) && isValidMockFlag(clientMockFlag) && !conflictingMockFlags
    ? {
        ...(serverMockFlag ? { AYRA_E2E_AUTH_MOCK: serverMockFlag } : {}),
        ...(clientMockFlag ? { NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK: clientMockFlag } : {}),
        NEXT_PUBLIC_AYRA_E2E_ISOLATED_BUILD: "1",
      }
    : {};

const nextConfig = {
  reactStrictMode: true,
  // Public build metadata, frozen into this artifact; never guess a runtime checkout.
  env: {
    NEXT_PUBLIC_AYRA_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "",
    ...isolatedMockEnv,
  },
  eslint: { ignoreDuringBuilds: true },
  // Separate build output for the fake-Supabase e2e suite (see e2e/fake-supabase/run-app.mjs)
  distDir: process.env.AYRA_NEXT_DIST_DIR || ".next",
  async redirects() {
    return [{
      source: "/market",
      has: [{ type: "query", key: "tab", value: "backtest" }],
      destination: "/academy?tab=backtests",
      permanent: true,
    },
    // Academy topics that moved to another direction keep their old address (content/academy/moved-topics.json)
    ...movedTopics.map(({ from, to }) => ({ source: from, destination: to, permanent: true }))];
  },
};
export default nextConfig;
