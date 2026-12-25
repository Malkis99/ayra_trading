import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { JOURNAL_CLOUD_PAGE_SIZE } from "../config";
import { JournalCloudError, type JournalCloudRemote } from "../remote";
import type { JournalCloudReadRow, JournalCloudTable, JournalCloudWriteRow } from "../records";

/**
 * Tests only: the cloud journal on a PostgreSQL with the project's own migrations (tables, RLS, grants and the 0004
 * trigger are the real ones; only Supabase's auth/storage schemas are the test stand-ins of supabase/tests/stub).
 * Never reads .env or a connection string.
 *
 * - by default: PGlite (PostgreSQL in memory, one connection for everybody)
 * - with AYRA_TEST_DB_LOCAL_ONLY=1 and a loopback PGHOST: a throw-away database on that server, one connection per device
 *
 * Not covered here: PostgREST and supabase-js. The statements below are the ones the Supabase client asks PostgREST for,
 * page by page, and errors arrive as the same JournalCloudError.
 */

type Rows = Record<string, unknown>[];
type Query = (sql: string, args?: unknown[]) => Promise<Rows>;
/** One connection. `tx` runs one request in one transaction, like PostgREST. */
interface Connection {
  exec(sql: string): Promise<unknown>;
  tx<T>(run: (query: Query) => Promise<T>): Promise<T>;
}
export interface TestCloud {
  /** What the tests run on ("PGlite" or "PostgreSQL <version>"). */
  readonly engine: string;
  /** The cloud as one more device of `userId` sees it. */
  device(userId: string): Promise<PostgresJournalRemote>;
  /** Owner's view, past RLS: every stored row of a table as text. */
  dump(table: JournalCloudTable): Promise<string>;
  /** Owner's switch of 0034 (only with `revisions`): refuse old clients' changes of existing records. */
  requireRevisions(userId: string, required: boolean): Promise<void>;
  /** Owner's own statement, past RLS (what a support person or another program could do to a row). */
  sql(statement: string, args?: unknown[]): Promise<Rows>;
  /** Applies 0034, or rolls it back. */
  migrate(up: boolean): Promise<void>;
  close(): Promise<void>;
}

const MIGRATIONS = ["0001_init", "0002_profile_defaults", "0003_nickname_cooldown", "0004_journal_sync", "0005_journal_attachments"];
/** `revisions`: with 0034 on top. Without it the database is the one Production has today. */
export interface TestCloudOptions { revisions?: boolean }
const readSql = (path: string) => readFileSync(`supabase/${path}.sql`, "utf8").replace(/CREATE EXTENSION IF NOT EXISTS "uuid-ossp";/, "");

export class PostgresJournalRemote implements JournalCloudRemote {
  /** Runs right before a write leaves the device: a test parks it here while another device exchanges. */
  beforeUpsert?: () => Promise<void>;

  constructor(private readonly db: Connection, private readonly userId: string) {}

  /** One request of the signed-in user: the role and the JWT claim are set for this transaction only. */
  private async request<T>(op: string, run: (query: Query) => Promise<T>): Promise<T> {
    try {
      return await this.db.tx(async (query) => {
        await query("SET LOCAL ROLE authenticated");
        await query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('TimeZone', 'UTC', true)", [this.userId]);
        return run(query);
      });
    } catch (e) {
      throw new JournalCloudError(op, (e as { code?: string }).code, e instanceof Error ? e.message : String(e));
    }
  }
  private async read(op: string, sql: string, args: unknown[]): Promise<JournalCloudReadRow[]> {
    // to_jsonb gives the times as PostgREST does (ISO text with microseconds), not as a driver's Date
    return (await this.request(op, (q) => q(`SELECT to_jsonb(r) AS r FROM (${sql}) r`, args))).map((x) => x.r as JournalCloudReadRow);
  }

  async currentUserId() {
    return this.userId;
  }
  async isSyncEnabled(userId: string) {
    const rows = await this.request("isSyncEnabled", (q) => q("SELECT cloud_sync FROM public.user_features WHERE user_id = $1", [userId]));
    return rows[0]?.cloud_sync === true;
  }
  async hasRevisions(userId: string) {
    const rows = await this.request("hasRevisions", (q) => q("SELECT * FROM public.user_features WHERE user_id = $1", [userId]));
    return Boolean(rows[0] && "journal_revision_required" in rows[0]);
  }
  async upsert(table: JournalCloudTable, rows: JournalCloudWriteRow[]) {
    if (!rows.length) return { written: [] };
    await this.beforeUpsert?.();
    // PostgREST sets exactly the columns of the payload, in the INSERT and in DO UPDATE
    const withRevision = rows.every((r) => r.expected_revision !== undefined);
    const names = ["id", "data", "device_id", ...(withRevision ? ["expected_revision"] : [])];
    const written = await this.request(`upsert:${table}`, (q) =>
      q(
        `INSERT INTO public.${table} (${names.join(", ")})
         SELECT ${names.join(", ")} FROM jsonb_to_recordset($1::jsonb) AS x(id text, data jsonb, device_id text, expected_revision bigint)
         ON CONFLICT (user_id, id) DO UPDATE SET ${names.map((n) => `${n} = EXCLUDED.${n}`).join(", ")}
         RETURNING id${withRevision ? ", revision::float8 AS revision" : ""}`,
        [JSON.stringify(rows)]
      )
    );
    const ids = written.map((r) => String(r.id));
    return withRevision ? { written: ids, revisions: Object.fromEntries(written.map((r) => [String(r.id), Number(r.revision)])) } : { written: ids };
  }
  async fetchByIds(table: JournalCloudTable, ids: string[], withRevision?: boolean) {
    return this.read(`fetchByIds:${table}`, `SELECT id, data, updated_at${withRevision ? ", revision" : ""} FROM public.${table} WHERE id = ANY($1::text[])`, [ids]);
  }
  async fetchSince(table: JournalCloudTable, since: string | null, withRevision?: boolean) {
    const out: JournalCloudReadRow[] = [];
    for (let from = 0; ; from += JOURNAL_CLOUD_PAGE_SIZE) {
      const page = await this.read(
        `fetch:${table}`,
        `SELECT id, data, updated_at${withRevision ? ", revision" : ""} FROM public.${table} WHERE $1::timestamptz IS NULL OR updated_at > $1::timestamptz
         ORDER BY updated_at, id LIMIT ${JOURNAL_CLOUD_PAGE_SIZE} OFFSET ${from}`,
        [since]
      );
      out.push(...page);
      if (page.length < JOURNAL_CLOUD_PAGE_SIZE) return out;
    }
  }
}

async function install(db: Connection, users: string[], options: TestCloudOptions): Promise<void> {
  await db.exec(readSql("tests/stub/supabase_stub"));
  await db.exec(readSql("tests/stub/storage_stub"));
  for (const name of [...MIGRATIONS, ...(options.revisions ? ["0034_journal_revisions"] : [])]) await db.exec(readSql(`migrations/${name}`));
  await db.tx(async (q) => {
    for (const [i, id] of users.entries()) {
      await q("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, `journal-${i}@test.invalid`]);
      await q("INSERT INTO public.user_features (user_id, cloud_sync) VALUES ($1, true) ON CONFLICT (user_id) DO UPDATE SET cloud_sync = true", [id]);
    }
  });
}
const ownerView = (db: Connection) => ({
  dump: async (table: JournalCloudTable) => (await db.tx((q) => q(`SELECT to_jsonb(t)::text AS r FROM public.${table} t`))).map((x) => String(x.r)).join("\n"),
  sql: (statement: string, args: unknown[] = []) => db.tx((q) => q(statement, args)),
  migrate: async (up: boolean) => void (await db.exec(readSql(`migrations/0034_journal_revisions${up ? "" : ".down"}`))),
  requireRevisions: async (userId: string, required: boolean) => void (await db.tx((q) => q("UPDATE public.user_features SET journal_revision_required = $2 WHERE user_id = $1", [userId, required]))),
});

async function pglite(users: string[], options: TestCloudOptions): Promise<TestCloud> {
  const lite = new PGlite();
  const db: Connection = {
    exec: (sql) => lite.exec(sql),
    tx: (run) => lite.transaction((t) => run(async (sql, args) => (await t.query<Record<string, unknown>>(sql, args)).rows)) as never,
  };
  await install(db, users, options);
  return { engine: "PGlite", device: async (userId) => new PostgresJournalRemote(db, userId), ...ownerView(db), close: () => lite.close() };
}

interface PgClient {
  connect(): Promise<void>;
  query(sql: string, args?: unknown[]): Promise<{ rows: Rows }>;
  end(): Promise<void>;
}
async function postgres(users: string[], options: TestCloudOptions): Promise<TestCloud> {
  // @ts-expect-error pg ships no types and @types/pg is not a dependency
  const pg = (await import("pg")).default as { Client: new (config: object) => PgClient };
  const config = { host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432), user: process.env.PGUSER || "postgres", password: process.env.PGPASSWORD || "" };
  const name = `ayra_journal01_${Date.now()}_${process.pid}`;
  const admin = new pg.Client({ ...config, database: "postgres" });
  const clients: PgClient[] = [];
  const connect = async (): Promise<Connection> => {
    const client = new pg.Client({ ...config, database: name });
    await client.connect();
    clients.push(client);
    return {
      exec: (sql) => client.query(sql),
      async tx(run) {
        await client.query("BEGIN");
        try {
          const result = await run(async (sql, args) => (await client.query(sql, args)).rows);
          await client.query("COMMIT");
          return result;
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        }
      },
    };
  };
  const close = async () => {
    // a connection that is already broken must not leave the throw-away database behind (JL-001)
    await Promise.allSettled(clients.map((c) => c.end()));
    try {
      await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    } finally {
      await admin.end();
    }
  };
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  try {
    const owner = await connect();
    await install(owner, users, options);
    const [{ v }] = await owner.tx((q) => q("SELECT current_setting('server_version') AS v"));
    return { engine: `PostgreSQL ${String(v)}`, device: async (userId) => new PostgresJournalRemote(await connect(), userId), ...ownerView(owner), close };
  } catch (e) {
    await close();
    throw e;
  }
}

export function openTestCloud(users: string[], options: TestCloudOptions = {}): Promise<TestCloud> {
  const real = process.env.AYRA_TEST_DB_LOCAL_ONLY === "1" && ["127.0.0.1", "localhost", "::1"].includes(process.env.PGHOST ?? "");
  return real ? postgres(users, options) : pglite(users, options);
}
