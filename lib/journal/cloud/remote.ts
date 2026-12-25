import type { SupabaseClient } from "@supabase/supabase-js";
import type { JournalCloudReadRow, JournalCloudTable, JournalCloudWriteRow } from "./records";
import { JOURNAL_CLOUD_PAGE_SIZE } from "./config";

/** Network side of the cloud journal. Every method may throw on network/server errors; the repository catches. */
export interface JournalCloudRemote {
  /** User of the current cloud session, or null when signed out / not configured. */
  currentUserId(): Promise<string | null>;
  /** user_features.cloud_sync for this user (0004). No row = off. */
  isSyncEnabled(userId: string): Promise<boolean>;
  /** Does the server keep journal revisions (migration 0034)? false = everything works as before it. */
  hasRevisions(userId: string): Promise<boolean>;
  /**
   * Insert or update by (user_id, id). Rows the server did not take (an older version than the one already stored or,
   * with `expected_revision`, one made from another revision) are missing from the returned ids.
   * `revisions`: the new revision of every written row, when the rows carried `expected_revision`.
   */
  upsert(table: JournalCloudTable, rows: JournalCloudWriteRow[]): Promise<{ written: string[]; revisions?: Record<string, number> }>;
  /** Current cloud rows by id (to see what the server kept instead of a refused version). */
  fetchByIds(table: JournalCloudTable, ids: string[], withRevision?: boolean): Promise<JournalCloudReadRow[]>;
  /** Rows changed after `since` (server time), oldest first; all rows when `since` is null. */
  fetchSince(table: JournalCloudTable, since: string | null, withRevision?: boolean): Promise<JournalCloudReadRow[]>;
}

export class JournalCloudError extends Error {
  constructor(
    public readonly op: string,
    public readonly code: string | undefined,
    message: string
  ) {
    super(message);
    this.name = "JournalCloudError";
  }
}

type ErrorLike = { code?: string; message?: string } | null;

function check(op: string, error: ErrorLike): void {
  if (error) throw new JournalCloudError(op, error.code, error.message || op);
}

const columns = (withRevision?: boolean) => (withRevision ? "id, data, updated_at, revision" : "id, data, updated_at");

/** Supabase implementation: the client is resolved lazily (null = Supabase not configured). */
export class SupabaseJournalRemote implements JournalCloudRemote {
  constructor(private readonly getClient: () => SupabaseClient | null) {}

  private client(): SupabaseClient {
    const c = this.getClient();
    if (!c) throw new JournalCloudError("client", undefined, "Supabase is not configured");
    return c;
  }

  async currentUserId(): Promise<string | null> {
    const c = this.getClient();
    if (!c) return null;
    const { data } = await c.auth.getSession();
    return data.session?.user?.id ?? null;
  }

  async isSyncEnabled(userId: string): Promise<boolean> {
    const { data, error } = await this.client()
      .from("user_features")
      .select("cloud_sync")
      .eq("user_id", userId)
      .maybeSingle();
    check("isSyncEnabled", error);
    return (data as { cloud_sync?: boolean } | null)?.cloud_sync === true;
  }

  async hasRevisions(userId: string): Promise<boolean> {
    // «*» because naming a column that is not there yet is an error; the row holds only this account's switches
    const { data, error } = await this.client().from("user_features").select("*").eq("user_id", userId).maybeSingle();
    check("hasRevisions", error);
    return Boolean(data && "journal_revision_required" in (data as object));
  }

  async upsert(table: JournalCloudTable, rows: JournalCloudWriteRow[]): Promise<{ written: string[]; revisions?: Record<string, number> }> {
    if (rows.length === 0) return { written: [] };
    const withRevision = rows.every((r) => r.expected_revision !== undefined);
    // Only id, data and device_id: user_id comes from the session (auth.uid()), the rest is filled by the server.
    // Rows skipped by the server's last-write-wins trigger are not returned.
    const { data, error } = await this.client().from(table).upsert(rows, { onConflict: "user_id,id" }).select(withRevision ? "id, revision" : "id");
    check(`upsert:${table}`, error);
    const taken = (data || []) as unknown as { id: string; revision?: number }[];
    const written = taken.map((r) => r.id);
    return withRevision ? { written, revisions: Object.fromEntries(taken.map((r) => [r.id, Number(r.revision)])) } : { written };
  }

  async fetchByIds(table: JournalCloudTable, ids: string[], withRevision?: boolean): Promise<JournalCloudReadRow[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.client().from(table).select(columns(withRevision)).in("id", ids);
    check(`fetchByIds:${table}`, error);
    return (data || []) as unknown as JournalCloudReadRow[];
  }

  async fetchSince(table: JournalCloudTable, since: string | null, withRevision?: boolean): Promise<JournalCloudReadRow[]> {
    const out: JournalCloudReadRow[] = [];
    for (let from = 0; ; from += JOURNAL_CLOUD_PAGE_SIZE) {
      let query = this.client().from(table).select(columns(withRevision));
      if (since) query = query.gt("updated_at", since);
      const { data, error } = await query
        .order("updated_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + JOURNAL_CLOUD_PAGE_SIZE - 1);
      check(`fetch:${table}`, error);
      const page = (data || []) as unknown as JournalCloudReadRow[];
      out.push(...page);
      if (page.length < JOURNAL_CLOUD_PAGE_SIZE) return out;
    }
  }
}
