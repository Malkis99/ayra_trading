import { NextResponse } from "next/server";
import { universeOwnerContext, ownerRequestOrigin } from "@/lib/universe/owner-admin";
import { validateCatalog, validateContentEntry } from "@/lib/universe/catalog.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const ID = /^[a-z][a-z0-9_]{0,39}\.[a-z][a-z0-9_]{0,79}$/;
const validRevision = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
function rpcError(error: { code?: string; message?: string }) {
  if (["revision_conflict", "publication_conflict", "quest_not_published", "quest_in_use"].includes(error.message ?? "")) return reply({ error: error.message }, 409);
  if (error.message === "revision_missing") return reply({ error: "revision_missing" }, 404);
  return reply({ error: "unavailable" }, 503);
}

export async function GET(request: Request) {
  const context = await universeOwnerContext(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!context.ok) return reply({ error: context.error }, context.status);
  const params = new URL(request.url).searchParams;
  const afterId = params.get("afterId"), afterRevision = params.get("afterRevision");
  if ((afterId === null) !== (afterRevision === null) || (afterId !== null && (!ID.test(afterId) || !validRevision(Number(afterRevision))))) return reply({ error: "invalid_cursor" }, 400);
  try {
    const { data, error } = await context.service.rpc("universe_owner_list", { p_after_id: afterId, p_after_revision: afterRevision === null ? null : Number(afterRevision), p_limit: 51 });
    if (error || !Array.isArray(data)) return reply({ error: "unavailable" }, 503);
    return reply({ rows: data.slice(0, 50).map(row => ({ entry: validateContentEntry({ id: row.content_id, revision: row.revision, kind: row.kind, feature: row.feature, names: row.names, definition: row.definition }), currentRevision: row.current_revision, currentActive: row.current_active })), hasMore: data.length > 50 });
  } catch { return reply({ error: "unavailable" }, 503); }
}

export async function POST(request: Request) {
  if (!ownerRequestOrigin(request)) return reply({ error: "forbidden" }, 403);
  const context = await universeOwnerContext(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!context.ok) return reply({ error: context.error }, context.status);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 2_000_000) return reply({ error: "invalid_catalog" }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "invalid_catalog" }, 400);
  } catch { return reply({ error: "invalid_catalog" }, 400); }
  try {
    if (body.action === "import") {
      let entries;
      try { entries = validateCatalog(body.manifest); } catch { return reply({ error: "invalid_catalog" }, 400); }
      const { data, error } = await context.service.rpc("universe_owner_import", { p_actor: context.actor, p_entries: entries });
      return error ? rpcError(error) : reply({ changed: data });
    }
    if (!(["publish", "retire"].includes(body.action)) || typeof body.id !== "string" || !ID.test(body.id) || !validRevision(body.revision)
      || !(body.expectedRevision === null && body.expectedActive === null || validRevision(body.expectedRevision) && typeof body.expectedActive === "boolean")) return reply({ error: "invalid_action" }, 400);
    if (body.action === "publish") {
      const { data, error } = await context.service.from("universe_content_revisions").select("content_id,revision,kind,feature,names,definition").eq("content_id", body.id).eq("revision", body.revision).maybeSingle();
      if (error) return reply({ error: "unavailable" }, 503);
      if (!data) return reply({ error: "revision_missing" }, 404);
      try { validateContentEntry({ id: data.content_id, revision: data.revision, kind: data.kind, feature: data.feature, names: data.names, definition: data.definition }); }
      catch { return reply({ error: "invalid_catalog" }, 400); }
    }
    const { data, error } = await context.service.rpc("universe_owner_publication", { p_actor: context.actor, p_action: body.action, p_id: body.id, p_revision: body.revision, p_expected_revision: body.expectedRevision, p_expected_active: body.expectedActive });
    return error ? rpcError(error) : reply({ changed: data });
  } catch { return reply({ error: "unavailable" }, 503); }
}
