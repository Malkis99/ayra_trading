// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const entries = JSON.parse(read("content/universe/catalog.json")).entries;
const actor = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const importEntries = (db, items) => db.query("SELECT public.universe_owner_import($1,$2::jsonb) AS changed", [actor, JSON.stringify(items)]);
const publication = (db, action, item, expectedRevision, expectedActive) => db.query("SELECT public.universe_owner_publication($1,$2,$3,$4,$5,$6) AS changed", [actor, action, item.id, item.revision, expectedRevision, expectedActive]);

it("protects owner RPCs, audits immutable drafts and rejects stale or unsafe publication", async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
    await db.exec(read("supabase/migrations/0037_universe_content_catalog.sql"));
    await db.exec(read("supabase/migrations/0038_universe_catalog_admin.sql"));
    await db.exec("SET ROLE authenticated");
    await expect(importEntries(db, entries)).rejects.toThrow();
    await expect(db.query("SELECT * FROM public.universe_owner_list(NULL,NULL,51)")).rejects.toThrow();
    await expect(publication(db, "publish", entries[0], null, null)).rejects.toThrow();
    await db.exec("RESET ROLE; SET ROLE service_role");
    expect((await importEntries(db, entries)).rows[0].changed).toBe(2);
    expect((await importEntries(db, entries)).rows[0].changed).toBe(0);
    await expect(importEntries(db, [{ ...entries[0], id: "skin.batched" }, { ...entries[0], names: { ru: "Иное", en: "Other" } }])).rejects.toThrow("revision_conflict");
    expect((await db.query("SELECT * FROM public.universe_owner_list(NULL,NULL,51)")).rows).toHaveLength(2);
    await db.exec("RESET ROLE; SET ROLE anon");
    expect((await db.query("SELECT * FROM public.universe_content_revisions")).rows).toHaveLength(0);
    await db.exec("RESET ROLE; SET ROLE service_role");
    expect((await publication(db, "publish", entries[0], null, null)).rows[0].changed).toBe(1);
    const second = { ...entries[0], revision: 2 }; await importEntries(db, [second]);
    await expect(publication(db, "publish", second, null, null)).rejects.toThrow("publication_conflict");
    expect((await publication(db, "publish", second, 1, true)).rows[0].changed).toBe(1);
    expect((await publication(db, "retire", second, 2, true)).rows[0].changed).toBe(1);
    expect((await publication(db, "retire", second, 2, false)).rows[0].changed).toBe(0);
    const quest = { id: "quest.test", revision: 1, kind: "quest", feature: "authorQuests", names: { ru: "Задание", en: "Quest" }, definition: { verification: "journal", rewardPolicy: "approved" } };
    const campaign = { id: "campaign.test", revision: 1, kind: "campaign", feature: "authorQuests", names: { ru: "Кампания", en: "Campaign" }, definition: { questIds: [quest.id] } };
    await importEntries(db, [quest, campaign]);
    await expect(publication(db, "publish", campaign, null, null)).rejects.toThrow("quest_not_published");
    await publication(db, "publish", quest, null, null); await publication(db, "publish", campaign, null, null);
    await expect(publication(db, "retire", quest, 1, true)).rejects.toThrow("quest_in_use");
    const audit = await db.query("SELECT action FROM public.universe_content_audit ORDER BY id");
    expect(audit.rows.map(row => row.action)).toEqual(["import","import","publish","import","publish","retire","import","import","publish","publish"]);
    await expect(db.query("UPDATE public.universe_content_audit SET action='retire'")).rejects.toThrow();
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(db.query("SELECT * FROM public.universe_content_audit")).rejects.toThrow();
    expect((await db.query("SELECT * FROM public.universe_content_revisions WHERE content_id='skin.pro_violet'")).rows).toHaveLength(0);
    await db.exec("RESET ROLE");
    await db.exec(read("supabase/migrations/0038_universe_catalog_admin.down.sql"));
    expect((await db.query("SELECT to_regclass('public.universe_content_revisions') AS name")).rows[0].name).not.toBeNull();
  } finally { await db.close(); }
}, 30000);
