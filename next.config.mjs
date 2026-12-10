import { readFileSync } from "node:fs";

const movedTopics = JSON.parse(readFileSync(new URL("./content/academy/moved-topics.json", import.meta.url), "utf8"));

/** @type {import('next').NextConfig} */
if (
  (process.env.AYRA_E2E_AUTH_MOCK === "1" || process.env.AYRA_E2E_AUTH_MOCK === "true") &&
  (process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production") &&
  process.env.CI !== "true" &&
  process.env.CI !== "1" &&
  !process.env.PLAYWRIGHT
) {
  throw new Error("AYRA_E2E_AUTH_MOCK cannot be enabled in production builds!");
}

const nextConfig = {
  reactStrictMode: true,
  // Public build metadata, frozen into this artifact; never guess a runtime checkout.
  env: { NEXT_PUBLIC_AYRA_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "" },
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
