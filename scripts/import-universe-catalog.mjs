import { readFile } from "node:fs/promises";
import pg from "pg";
import { pathToFileURL } from "node:url";
import { validateCatalog } from "../lib/universe/catalog.mjs";

export async function importDrafts(client, entries) {
  validateCatalog({ schemaVersion: 1, entries });
  await client.query("BEGIN");
  try {
    for (const entry of entries) {
      const values = [entry.id, entry.revision, entry.kind, entry.feature, JSON.stringify(entry.names), JSON.stringify(entry.definition)];
      const inserted = await client.query(`INSERT INTO public.universe_content_revisions (content_id,revision,kind,feature,names,definition)
        VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb) ON CONFLICT (content_id,revision) DO NOTHING RETURNING content_id`, values);
      if (inserted.rows.length === 0) {
        const existing = await client.query(`SELECT 1 FROM public.universe_content_revisions WHERE content_id=$1 AND revision=$2 AND kind=$3 AND feature=$4 AND names=$5::jsonb AND definition=$6::jsonb`, values);
        if (existing.rows.length !== 1) throw Error(`${entry.id}@${entry.revision}: revision already exists with different content`);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function publishDrafts(client, entries) {
  validateCatalog({ schemaVersion: 1, entries });
  await client.query("BEGIN");
  try {
    const publishing = new Set(entries.map(entry => entry.id));
    if (publishing.size !== entries.length) throw Error("Publication requires one revision per content ID");
    for (const entry of entries) {
      const exact = await client.query(`SELECT 1 FROM public.universe_content_revisions WHERE content_id=$1 AND revision=$2 AND kind=$3 AND feature=$4 AND names=$5::jsonb AND definition=$6::jsonb`, [entry.id, entry.revision, entry.kind, entry.feature, JSON.stringify(entry.names), JSON.stringify(entry.definition)]);
      if (exact.rows.length !== 1) throw Error(`${entry.id}@${entry.revision}: import matching draft first`);
      for (const questId of entry.definition.questIds ?? []) {
        if (publishing.has(questId)) continue;
        const published = await client.query("SELECT 1 FROM public.universe_content_publications WHERE content_id=$1 AND active", [questId]);
        if (published.rows.length !== 1) throw Error(`${entry.id}: missing published quest ${questId}`);
      }
    }
    for (const entry of entries) {
      await client.query(`INSERT INTO public.universe_content_publications (content_id,revision,active) VALUES ($1,$2,true)
        ON CONFLICT (content_id) DO UPDATE SET revision=EXCLUDED.revision,active=true,changed_at=now()`, [entry.id, entry.revision]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
async function main() {
  const [path, mode, ...extra] = process.argv.slice(2);
  if (!path || extra.length || (mode && !["--apply-local", "--publish-local"].includes(mode))) throw Error("Usage: node scripts/import-universe-catalog.mjs <manifest.json> [--apply-local | --publish-local]");
  const entries = validateCatalog(JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")));
  if (!mode) {
    console.log(`Validated ${entries.length} revision(s); no database changes.`);
    for (const entry of entries) console.log(`${entry.id}@${entry.revision} ${entry.feature}`);
    return;
  }
  const connectionString = process.env.AYRA_UNIVERSE_CATALOG_DATABASE_URL;
  if (!connectionString) throw Error("Missing AYRA_UNIVERSE_CATALOG_DATABASE_URL");
  const url = new URL(connectionString);
  if (url.search || !["postgres:", "postgresql:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw Error("Only an explicitly configured local database is supported by this command");
  const client = new pg.Client({ connectionString });
  try {
    await client.connect();
    if (mode === "--publish-local") {
      await publishDrafts(client, entries);
      console.log(`Published ${entries.length} revision(s).`);
    } else {
      await importDrafts(client, entries);
      console.log(`Imported ${entries.length} draft revision(s); publication unchanged.`);
    }
  } finally { await client.end(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error(error instanceof Error ? error.message : "Catalog import failed"); process.exitCode = 1; });
}
