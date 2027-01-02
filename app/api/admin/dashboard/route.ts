import { NextResponse } from "next/server";
import { universeOwnerContext } from "@/lib/universe/owner-admin";
import { billingFeatures } from "@/lib/billing/features";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  const context = await universeOwnerContext(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!context.ok) return reply({ error: context.error }, context.status);
  const params = new URL(request.url).searchParams;
  const section = params.get("section") ?? "overview";
  try {
    if (section === "overview") {
      const { data, error } = await context.service.rpc("ayra_admin_overview");
      if (error || !data) return reply({ error: "unavailable" }, 503);
      return reply({ metrics: data, system: { catalogDatabase: process.env.AYRA_UNIVERSE_CATALOG_DB === "1", administration: process.env.AYRA_UNIVERSE_ADMIN_ENABLED === "1", creemTest: process.env.CREEM_TEST_ENABLED === "1" && process.env.VERCEL_ENV !== "production", releasedFeatures: Object.values(billingFeatures).filter(feature => feature.released).length, totalFeatures: Object.keys(billingFeatures).length } });
    }
    if (section === "finance") {
      const { data, error } = await context.service.rpc("ayra_admin_sandbox_finance");
      if (error || !data) return reply({ error: "unavailable" }, 503);
      return reply(data);
    }
    if (section === "accounts") {
      const query = (params.get("q") ?? "").trim(), plan = params.get("plan");
      const offset = Number(params.get("offset") ?? "0");
      const billingOnly = params.get("billingOnly") === "1";
      if (query.length > 200 || (plan !== null && !["Free", "Pro", "Elite"].includes(plan)) || !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483596) return reply({ error: "invalid_filter" }, 400);
      const { data, error } = await context.service.rpc("ayra_admin_accounts", { p_query: query, p_plan: plan, p_billing_only: billingOnly, p_offset: offset, p_limit: 51 });
      if (error || !Array.isArray(data)) return reply({ error: "unavailable" }, 503);
      return reply({ rows: data.slice(0, 50), hasMore: data.length > 50 });
    }
    if (section === "audit") {
      const before = params.get("before");
      if (before !== null && !/^[1-9][0-9]{0,15}$/.test(before)) return reply({ error: "invalid_filter" }, 400);
      const { data, error } = await context.service.rpc("ayra_admin_audit", { p_before: before, p_limit: 51 });
      if (error || !Array.isArray(data)) return reply({ error: "unavailable" }, 503);
      return reply({ rows: data.slice(0, 50), hasMore: data.length > 50 });
    }
    return reply({ error: "invalid_filter" }, 400);
  } catch { return reply({ error: "unavailable" }, 503); }
}
