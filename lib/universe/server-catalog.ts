import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateContentEntry } from "./catalog.mjs";
import { bundledMembershipStyles, toMembershipStyle, type MembershipStyle } from "@/lib/billing/universe-appearance";

const columns = "content_id,revision,kind,feature,names,definition";
type ContentRow = { content_id: string; revision: number; kind: string; feature: string; names: unknown; definition: unknown };
function styleFromRow(row: ContentRow) {
  return toMembershipStyle(validateContentEntry({ id: row.content_id, revision: row.revision, kind: row.kind, feature: row.feature, names: row.names, definition: row.definition }));
}

/** RLS returns only the active published revision. No draft or service credentials are exposed. */
export async function readMembershipStyles(): Promise<MembershipStyle[]> {
  if (process.env.AYRA_UNIVERSE_CATALOG_DB !== "1") return bundledMembershipStyles;
  const client = createSupabaseServerClient();
  if (!client) throw Error("Catalog unavailable");
  const result: MembershipStyle[] = [];
  let after: string | undefined;
  const pageSize = 100;
  for (;;) {
    let query = client.from("universe_content_revisions").select(columns)
      .eq("kind", "skin").eq("definition->>type", "palette").order("content_id").limit(pageSize);
    if (after) query = query.gt("content_id", after);
    const { data, error } = await query;
    if (error || !data) throw Error("Catalog unavailable");
    for (const row of data) {
      const style = styleFromRow(row);
      if (style) result.push(style);
    }
    if (data.length < pageSize) return result;
    const next = data[data.length - 1].content_id;
    if (after && next <= after) throw Error("Catalog pagination failed");
    after = next;
  }
}

export async function readMembershipStyle(id: string, revision: number): Promise<MembershipStyle | null> {
  if (process.env.AYRA_UNIVERSE_CATALOG_DB !== "1") return bundledMembershipStyles.find(style => style.id === id && style.revision === revision) ?? null;
  const client = createSupabaseServerClient();
  if (!client) throw Error("Catalog unavailable");
  const { data, error } = await client.from("universe_content_revisions").select(columns)
    .eq("content_id", id).eq("revision", revision).eq("kind", "skin").maybeSingle();
  if (error) throw Error("Catalog unavailable");
  return data ? styleFromRow(data) : null;
}
