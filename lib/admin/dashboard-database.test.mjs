// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
const read = name => readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
it("dashboard procedures are private and compute account and entitlement status from actual records", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,created_at timestamptz DEFAULT now());
      CREATE TABLE public.billing_entitlements(user_id uuid PRIMARY KEY,plan text,status text,paid_through timestamptz);
      INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','active@example.com',now()),('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','expired@example.com',now()),('cccccccc-cccc-4ccc-cccc-cccccccccccc','guest@example.com',NULL);
      INSERT INTO public.billing_entitlements VALUES ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','Pro','ending',now()+interval '1 day'),('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','Elite','active',now()-interval '1 day');`);
    await db.exec(read("0037_universe_content_catalog.sql")); await db.exec(read("0038_universe_catalog_admin.sql")); await db.exec(read("0039_admin_dashboard.sql"));
    for (const role of ["anon","authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      await expect(db.query("SELECT public.ayra_admin_overview()")).rejects.toThrow();
      await expect(db.query("SELECT * FROM public.ayra_admin_accounts('',NULL,false,0,51)")).rejects.toThrow();
      await expect(db.query("SELECT * FROM public.ayra_admin_audit(NULL,51)")).rejects.toThrow();
      await db.exec("RESET ROLE");
    }
    await db.exec("SET ROLE service_role");
    const metrics = (await db.query("SELECT public.ayra_admin_overview() AS metrics")).rows[0].metrics;
    expect(metrics).toMatchObject({ accounts: 3, verifiedAccounts: 2, pro: 1, elite: 0, ending: 1, published: 0 });
    const rows = (await db.query("SELECT * FROM public.ayra_admin_accounts('',NULL,false,0,51)")).rows;
    expect(rows).toMatchObject([{ email: "active@example.com", plan: "Pro", verified: true },{ email: "expired@example.com", plan: "Free", verified: true },{ email: "guest@example.com", plan: "Free", verified: false }]);
    expect((await db.query("SELECT * FROM public.ayra_admin_accounts('EXPIRED','Free',false,0,51)")).rows).toHaveLength(1);
    expect((await db.query("SELECT * FROM public.ayra_admin_accounts('%',NULL,false,0,51)")).rows).toHaveLength(0);
    expect((await db.query("SELECT * FROM public.ayra_admin_accounts('','Elite',true,0,51)")).rows).toMatchObject([{ email: "expired@example.com", plan: "Free", subscribed_plan: "Elite" }]);
    await db.exec("RESET ROLE"); await db.exec(read("0039_admin_dashboard.down.sql"));
    expect((await db.query("SELECT to_regclass('public.universe_content_audit') AS name")).rows[0].name).not.toBeNull();
  } finally { await db.close(); }
}, 30000);
