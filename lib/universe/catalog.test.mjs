// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { validateCatalog } from "./catalog.mjs";
import { importDrafts, publishDrafts } from "../../scripts/import-universe-catalog.mjs";
const seed = JSON.parse(readFileSync(new URL("../../content/universe/catalog.json", import.meta.url), "utf8"));
const entries = validateCatalog(seed);
const migration = readFileSync(new URL("../../supabase/migrations/0037_universe_content_catalog.sql", import.meta.url), "utf8");
const down = readFileSync(new URL("../../supabase/migrations/0037_universe_content_catalog.down.sql", import.meta.url), "utf8");

const manifest = entries => ({ schemaVersion: 1, entries });
describe("Universe manifest", () => {
  it("accepts new versions and rejects duplicate, malformed and unauthorized feature definitions", () => {
    expect(validateCatalog(manifest([{ ...entries[0], revision: 2 }]))).toHaveLength(1);
    expect(() => validateCatalog(manifest([entries[0], entries[0]]))).toThrow("duplicate");
    expect(() => validateCatalog(manifest([{ ...entries[0], feature: "journal" }]))).toThrow("feature");
    expect(() => validateCatalog(manifest([{ ...entries[0], definition: { ...entries[0].definition, top: "url(https://x)" } }]))).toThrow("palette");
    expect(() => validateCatalog(manifest([{ id: "quest.demo", kind: "quest", revision: 1, feature: "authorQuests", names: { ru: "Задание", en: "Quest" }, definition: { verification: "journal", rewardPolicy: "authorDefault", xp: 999999 } }]))).toThrow("fields");
  });
  it("keeps localization, asset paths and references constrained", () => {
    const record = { id: "equipment.hat", kind: "equipment", revision: 1, feature: "proCosmetics", names: { ru: "Шляпа", en: "Hat" }, definition: { asset: "universe/hats/hat.glb", slot: "head" } };
    expect(validateCatalog(manifest([record]))).toHaveLength(1);
    expect(() => validateCatalog(manifest([{ ...record, definition: { asset: "universe/../secret.glb", slot: "head" } }]))).toThrow("equipment");
    expect(() => validateCatalog(manifest([{ ...record, names: { ru: "", en: "Hat" } }]))).toThrow("names");
  });
});

describe("Universe catalog database", () => {
  it("imports atomically, hides draft and retired revisions, publishes explicitly and preserves history", async () => {
    const db = new PGlite();
    try {
      await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
      await db.exec(migration);
      await db.exec("SET ROLE service_role");
      await importDrafts(db, entries);
      await importDrafts(db, entries);
      expect((await db.query("SELECT * FROM public.universe_content_revisions")).rows).toHaveLength(2);
      const newEntry = { ...entries[0], id: "skin.new_style" };
      await expect(importDrafts(db, [newEntry, { ...entries[0], names: { ru: "Другое", en: "Different" } }])).rejects.toThrow("different content");
      expect((await db.query("SELECT * FROM public.universe_content_revisions WHERE content_id='skin.new_style'")).rows).toHaveLength(0);
      await db.exec("RESET ROLE; SET ROLE anon");
      expect((await db.query("SELECT * FROM public.universe_content_revisions")).rows).toHaveLength(0);
      await expect(db.query("UPDATE public.universe_content_publications SET active=true")).rejects.toThrow();
      await db.exec("RESET ROLE; SET ROLE service_role");
      const campaign = { id: "campaign.learning", revision: 1, kind: "campaign", feature: "authorQuests", names: { ru: "Кампания", en: "Campaign" }, definition: { questIds: ["quest.learning"] } };
      const quest = { id: "quest.learning", revision: 1, kind: "quest", feature: "authorQuests", names: { ru: "Задание", en: "Quest" }, definition: { verification: "journal", rewardPolicy: "reviewed" } };
      await importDrafts(db, [campaign, quest]);
      await expect(publishDrafts(db, [campaign])).rejects.toThrow("missing published quest");
      await publishDrafts(db, [campaign, quest]);
      await publishDrafts(db, entries);
      const revision2 = { ...entries[0], revision: 2 };
      await importDrafts(db, [revision2]);
      await expect(db.query("UPDATE public.universe_content_revisions SET revision=3")).rejects.toThrow();
      await db.exec("RESET ROLE; SET ROLE authenticated");
      expect((await db.query("SELECT revision FROM public.universe_content_revisions WHERE content_id='skin.pro_violet'")).rows).toEqual([{ revision: 1 }]);
      await db.exec("RESET ROLE; SET ROLE service_role");
      await publishDrafts(db, [revision2]);
      await db.exec("RESET ROLE; SET ROLE anon");
      expect((await db.query("SELECT revision FROM public.universe_content_revisions WHERE content_id='skin.pro_violet'")).rows).toEqual([{ revision: 2 }]);
      await db.exec("RESET ROLE; SET ROLE service_role");
      await db.query("UPDATE public.universe_content_publications SET active=false WHERE content_id='skin.pro_violet'");
      expect((await db.query("SELECT revision FROM public.universe_content_revisions WHERE content_id='skin.pro_violet'")).rows).toHaveLength(2);
      await db.exec("RESET ROLE; SET ROLE anon");
      expect((await db.query("SELECT * FROM public.universe_content_revisions WHERE content_id='skin.pro_violet'")).rows).toHaveLength(0);
      await db.exec("RESET ROLE");
      await db.exec(down);
      await db.exec(down);
      expect((await db.query("SELECT to_regclass('public.universe_content_revisions') AS relation")).rows[0].relation).toBeNull();
    } finally { await db.close(); }
  }, 30000);
});
