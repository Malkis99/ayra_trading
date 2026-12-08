#!/usr/bin/env node
// AYRA Trading — Q4.7 hosted Supabase pilot (docs/q4-7-hosted-pilot-plan.md). For a SEPARATE, disposable project only.
//
//   node --import ./scripts/hosted-pilot/ts-resolve.mjs scripts/hosted-pilot/pilot.mjs <step> --target <pilot ref> [--confirm <pilot ref>] […]
//
// Read only (no --confirm):
//   preflight                 P0  what the project allows; that it holds nothing of AYRA and no other user
//   check-schema              P1b after the migrations: triggers, owners, privileges (supabase/checks/pilot_0023_hosted.sql)
//   leftovers --user <id>     P9  what is left of a deleted account (counts and yes/no only)
// Writing into the PILOT (each needs --confirm <ref>; all but init-marker also need the pilot marker in the database):
//   init-marker               marks the empty project as the pilot (public.ayra_pilot_marker)
//   migrate                   P1  applies supabase/migrations 0001… in order (every file not yet applied: check the list first) (each once; the list is kept in the marker table)
//   race [--only P2.2]        P2/P3 uploads against a deletion, ordered by locks (no sleeps); --only P2.2 runs that one
//   auth-after-delete         P4  what Auth answers a deleted account's tokens
//   amr                       P5  the amr of every sign-in method and of a refresh (observed; the app no longer reads it)
//   reauth                    P5b the deletion's proof made now (password / one-time code) through the app's own handler and
//                                 auth checks, against the pilot's Auth; stops before the deletion starts (nothing deleted)
//   delete                    P6  the whole deletion through the app's route (a local `serve` of this repo)
//   resume                    P7  a deletion that fails half-way, continued through the route
//   volume [--files N]        P8  many files, timed
//   cleanup                   removes every pilot test account that is still there (only ayra-pilot-…@example.com)
//   rollback --to NNNN        DANGEROUS: applies the .down files from the newest applied migration back to NNNN, NNNN
//                             included. --to is required (no default); the whole plan is checked before any .down file
//                             runs. A disposable pilot is safer deleted than rolled back (docs/q4-7-hosted-pilot-plan.md, 6)
// Not against the database:
//   serve [--port 3200]       builds and starts THIS repo locally against the pilot (deletion flag on only in that process)
//
// Never prints a key, a password, a token or a connection string. Results go to pilot-runs/<run>/ (ignored by git).
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { PilotTargetError, describeEnv, loadPilotEnvFile, resolvePilotTarget } from "./env.mjs";
import {
  PILOT_EMAIL_RE, SECRETS_DIR, attachNoticeLog, buildServeEnv, forgetSecrets, isDeletedResponse, isRetryResponse, nextEnvFiles,
  migrationFiles, noticeCounts, parseRollbackTo, planCleanup, readRegistry, redact, runRollback, secureDir, serveEnvProblems,
  verifyKeysOwnership, writeSecretFile,
} from "./lib.mjs";

const BUCKET = "journal-attachments";
// next to this script, not the working directory: the rollback guard reads it before anything else
const MIGRATIONS_DIR = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
const EMAIL_PREFIX = "ayra-pilot-";
const argv = process.argv.slice(2);
const step = argv[0];
const opt = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const WRITE_STEPS = new Set(["init-marker", "migrate", "race", "auth-after-delete", "amr", "reauth", "delete", "resume", "volume", "cleanup", "rollback", "forget-secrets"]);
const READ_STEPS = new Set(["preflight", "check-schema", "leftovers", "serve"]);
// never in any output: the keys, the database address, and every password / token this run holds (redact())
const secrets = new Set();

let env;
let T;
try {
  if (!WRITE_STEPS.has(step) && !READ_STEPS.has(step)) throw new PilotTargetError(`unknown step «${step ?? ""}» (see the header of this file)`);
  // rollback: an explicit --to, checked before the settings are read and before any network or database connection
  if (step === "rollback") {
    const r = parseRollbackTo(argv, migrationFiles(MIGRATIONS_DIR));
    if (!r.ok) throw new PilotTargetError(r.reason);
  }
  env = loadPilotEnvFile();
  T = resolvePilotTarget(env, argv);
  for (const v of [T.anonKey, T.serviceKey, T.dbUrl, env.AYRA_PILOT_DB_URL]) secrets.add(v);
  if (WRITE_STEPS.has(step) && !T.confirmed) throw new PilotTargetError(`«${step}» writes into the pilot project: add --confirm <the pilot ref>`);
} catch (e) {
  if (e instanceof PilotTargetError) {
    console.error(`REFUSED ${e.message}`);
    if (env) console.error(JSON.stringify(describeEnv(env)));
    process.exit(2);
  }
  throw e;
}

// ---------------------------------------------------------------- output
const run = opt("--run", new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14));
if (!/^[0-9]{14}$/.test(run)) {
  console.error("REFUSED --run must be 14 digits (a time stamp)");
  process.exit(2);
}
const outDir = path.join("pilot-runs", run);
mkdirSync(outDir, { recursive: true });
const results = [];
// every NOTICE / WARNING / INFO the database sends on any connection of this step (formatNotice: no detail, redacted)
const notices = [];
let noticeContext = null;
const say = (line) => console.log(redact(line, secrets));
function check(name, pass, detail = {}) {
  results.push({ name, pass: !!pass, ...detail });
  say(`${pass ? "PASS" : "FAIL"} ${name}${Object.keys(detail).length ? " " + JSON.stringify(detail) : ""}`);
}
function note(name, detail) {
  results.push({ name, note: true, ...detail });
  say(`NOTE ${name} ${JSON.stringify(detail)}`);
}
function finish() {
  if (notices.length) {
    say(`NOTE server messages ${JSON.stringify(noticeCounts(notices))}`);
    for (const n of notices) if (n.severity !== "NOTICE" && n.severity !== "DEBUG" && n.severity !== "LOG") say(`${n.severity} ${JSON.stringify(n)}`);
  }
  const report = () => ({ step, run, at: new Date().toISOString(), results, notices });
  let text = JSON.stringify(report(), null, 2);
  const clean = redact(text, secrets);
  if (clean !== text) {
    // a secret reached the report: it is not written, and the step fails
    results.push({ name: "no secret in the report", pass: false });
    text = redact(JSON.stringify(report(), null, 2), secrets);
    console.log("FAIL no secret in the report (redacted before writing)");
  } else text = clean;
  writeFileSync(path.join(outDir, `${step}.json`), text);
  const failed = results.filter((r) => r.pass === false).length;
  console.log(`${failed ? "SOME CHECKS FAILED" : "ALL CHECKS PASSED"} (${step}; ${path.join(outDir, step + ".json")})`);
  process.exit(failed ? 1 : 0);
}

// every step first proves, read only, that both keys are accepted by the pilot's own gateway (and the anon key is not admin)
if (step !== "forget-secrets") {
  const problems = await verifyKeysOwnership(T);
  if (problems.length) {
    for (const pr of problems) console.error(`REFUSED ${pr}`);
    process.exit(2);
  }
}

// ---------------------------------------------------------------- connections
// TLS with the certificate checked against Supabase's own CA (Project Settings → Database → SSL: download the certificate)
const dbCa = readFileSync(T.dbCaFile, "utf8");
async function connect({ readOnly = false } = {}) {
  const c = new pg.Client({ connectionString: T.dbUrl, ssl: { ca: dbCa, rejectUnauthorized: true }, application_name: "ayra-pilot" });
  attachNoticeLog(c, notices, secrets, () => noticeContext);
  await c.connect();
  if (readOnly) await c.query("SET default_transaction_read_only = on");
  return c;
}
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = () => createClient(T.url, T.serviceKey, opts);
const anon = () => createClient(T.url, T.anonKey, opts);
const sqlFile = (f) => readFileSync(path.join("supabase", f), "utf8");
const errInfo = (e) => (e ? { status: e.status ?? null, code: e.code ?? e.error_code ?? null, message: String(e.message ?? e).slice(0, 160) } : null);

async function requireMarker(db) {
  const has = (await db.query("SELECT to_regclass('public.ayra_pilot_marker') IS NOT NULL AS ok")).rows[0].ok;
  const ref = has ? (await db.query("SELECT project_ref FROM public.ayra_pilot_marker LIMIT 1")).rows[0]?.project_ref : null;
  if (ref !== T.ref) {
    console.error("REFUSED this database is not marked as the pilot (run init-marker on the empty pilot project first)");
    process.exit(2);
  }
}

// ---------------------------------------------------------------- test accounts
function saveUser(u) {
  // the registry cleanup relies on: ids and e-mails only (reports may be shared)
  const reg = path.join(outDir, "accounts.json");
  const list = existsSync(reg) ? JSON.parse(readFileSync(reg, "utf8")) : [];
  list.push({ id: u.id, email: u.email, role: u.role });
  writeFileSync(reg, JSON.stringify(list, null, 2));
  // the passwords: a folder only this user can read, never in git (.gitignore), removed by forget-secrets
  if (!secureDir(SECRETS_DIR)) throw new Error(`cannot restrict ${SECRETS_DIR} to this user — no test account is kept`);
  const f = path.join(SECRETS_DIR, `${run}.accounts.secret.json`);
  const secret = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
  secret.push({ id: u.id, password: u.password });
  writeSecretFile(f, JSON.stringify(secret));
  secrets.add(u.password);
}
async function newUser(db, role, { cloud = true } = {}) {
  const email = `${EMAIL_PREFIX}${run}-${role}-${randomBytes(3).toString("hex")}@example.com`;
  if (!PILOT_EMAIL_RE.test(email)) throw new Error("internal: a test e-mail outside the pilot pattern");
  const password = randomBytes(18).toString("base64url");
  secrets.add(password);
  const { data, error } = await service().auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(`createUser: ${JSON.stringify(errInfo(error))}`);
  const u = { id: data.user.id, email, password, role };
  saveUser(u); // pilot-runs/ only: the pilot's own throwaway accounts
  if (cloud) await db.query("INSERT INTO public.user_features (user_id, cloud_sync) VALUES ($1, TRUE) ON CONFLICT (user_id) DO UPDATE SET cloud_sync = TRUE", [u.id]);
  return u;
}
async function signIn(u) {
  const c = anon();
  const { data, error } = await c.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error || !data.session) throw new Error(`signIn: ${JSON.stringify(errInfo(error))}`);
  secrets.add(data.session.access_token);
  secrets.add(data.session.refresh_token);
  return { client: c, session: data.session };
}
const fileBytes = (n) => {
  const b = Buffer.alloc(n);
  b.write("RIFF", 0);
  b.write("WEBP", 8);
  return b;
};
async function upload(client, u, name, bytes = fileBytes(64)) {
  const { data, error } = await client.storage.from(BUCKET).upload(`${u.id}/${name}.webp`, bytes, { contentType: "image/webp", upsert: false });
  return { ok: !error && !!data, error: errInfo(error) };
}
async function uploadMany(client, u, n, prefix = "f") {
  let ok = 0;
  const names = Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(5, "0")}`);
  for (let i = 0; i < names.length; i += 16) {
    const r = await Promise.all(names.slice(i, i + 16).map((nm) => upload(client, u, nm)));
    ok += r.filter((x) => x.ok).length;
  }
  return ok;
}
async function filesOf(db, id) {
  return Number((await db.query(
    "SELECT count(*) n FROM storage.objects WHERE bucket_id = $2 AND ((storage.foldername(name))[1] = $1 OR owner_id = $1)", [id, BUCKET])).rows[0].n);
}
async function rowExists(db, name) {
  return (await db.query("SELECT 1 FROM storage.objects WHERE bucket_id = $1 AND name = $2", [BUCKET, name])).rowCount > 0;
}

// ---------------------------------------------------------------- lock observation (the race steps are ordered by locks)
async function lockKey(db, id) {
  return (await db.query("SELECT public.account_deletion_lock_key($1)::text AS k", [id])).rows[0].k;
}
/** waits until n sessions wait on the account's deletion lock (a bigint advisory key: classid = high, objid = low 32 bits) */
async function waitWaiters(db, key, n, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const r = await db.query(
      `SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND objsubid = 1
         AND classid::bigint = (($1::bigint >> 32) & 4294967295) AND objid::bigint = ($1::bigint & 4294967295)`, [key]);
    if (r.rows[0].n >= n) return true;
    await new Promise((res) => setTimeout(res, 20));
  }
  return false;
}

/** who holds and who waits on the account's lock now: our own sessions by name, every other one as «storage server» */
async function lockPicture(db, key, ours) {
  const r = await db.query(
    `SELECT l.pid, l.mode, l.granted, a.application_name, a.wait_event_type, left(regexp_replace(coalesce(a.query, ''), '\\s+', ' ', 'g'), 60) AS query,
            a.xact_start
       FROM pg_locks l LEFT JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.locktype = 'advisory' AND l.objsubid = 1
        AND l.classid::bigint = (($1::bigint >> 32) & 4294967295) AND l.objid::bigint = ($1::bigint & 4294967295)
      ORDER BY l.granted DESC, a.xact_start`, [key]);
  // the query text only as a short prefix, and never one that carries request claims (e-mail, role) or a token
  const safe = (q) => (/jwt|claim|token|password|secret/i.test(q) ? "[hidden]" : q.slice(0, 40));
  return r.rows.map((x) => ({ who: ours[x.pid] ?? "storage server", mode: x.mode, granted: x.granted, waiting_on: x.wait_event_type, query: safe(x.query) }));
}

// ---------------------------------------------------------------- the app's route (a local build of this repo against the pilot)
const APP = opt("--app", "http://localhost:3200");
async function routeSession(u) {
  const jar = new Map();
  const c = createServerClient(T.url, T.anonKey, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))) },
  });
  const { error } = await c.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw new Error(`route sign-in: ${JSON.stringify(errInfo(error))}`);
  return () => [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
}
async function callRoute(cookie, body) {
  const t0 = Date.now();
  const r = await fetch(`${APP}/api/account/delete`, { method: body ? "POST" : "GET", headers: { cookie: cookie(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try {
    json = await r.json();
  } catch {
    json = null;
  }
  return { status: r.status, body: json, ms: Date.now() - t0 };
}
async function deleteThroughRoute(u, { maxCalls = 10 } = {}) {
  const cookie = await routeSession(u);
  const calls = [];
  for (let i = 0; i < maxCalls; i++) {
    const r = await callRoute(cookie, { confirm: "DELETE", password: u.password });
    const deleted = isDeletedResponse(r.status, r.body);
    calls.push({ status: r.status, ms: r.ms, deleted, state: r.body?.state ?? null, error: r.body?.error ?? null, retry: r.body?.retry ?? null });
    if (deleted) break;
    if (!isRetryResponse(r.status, r.body)) break;
  }
  return calls;
}

// ---------------------------------------------------------------- leftovers of a deleted account (counts and yes/no only)
async function leftovers(db, id, email) {
  const one = async (sql, args = [id]) => Number((await db.query(sql, args)).rows[0]?.n ?? 0);
  const out = {};
  out.auth_users = await one("SELECT count(*) n FROM auth.users WHERE id = $1");
  out.auth_identities = await one("SELECT count(*) n FROM auth.identities WHERE user_id = $1");
  out.auth_sessions = await one("SELECT count(*) n FROM auth.sessions WHERE user_id = $1");
  out.auth_refresh_tokens = await one("SELECT count(*) n FROM auth.refresh_tokens WHERE user_id = $1::text");
  out.auth_mfa_factors = await one("SELECT count(*) n FROM auth.mfa_factors WHERE user_id = $1");
  if ((await db.query("SELECT to_regclass('auth.one_time_tokens') IS NOT NULL ok")).rows[0].ok) out.auth_one_time_tokens = await one("SELECT count(*) n FROM auth.one_time_tokens WHERE user_id = $1");
  const tables = (await db.query(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'user_id' AND NOT a.attisdropped)`)).rows.map((r) => r.relname);
  let publicRows = 0;
  for (const t of tables) publicRows += await one(`SELECT count(*) n FROM public.${pg.escapeIdentifier(t)} WHERE user_id::text = $1::text`);
  out.public_rows = publicRows + (await one("SELECT count(*) n FROM public.profiles WHERE id = $1"));
  out.storage_objects = await filesOf(db, id);
  // the Auth audit log keeps the system's own records (owner decision: not deleted by AYRA) — only what is there
  if ((await db.query("SELECT to_regclass('auth.audit_log_entries') IS NOT NULL ok")).rows[0].ok) {
    try {
      const a = (await db.query(
        `SELECT count(*)::int n, coalesce(jsonb_agg(DISTINCT payload ->> 'action'), '[]') actions,
                bool_or($2::text IS NOT NULL AND payload::text ILIKE '%' || $2::text || '%') has_email,
                bool_or(coalesce(ip_address::text, '') <> '') has_ip
           FROM auth.audit_log_entries WHERE payload::text LIKE '%' || $1::text || '%'`, [id, email || null])).rows[0];
      out.audit_log = { entries: a.n, actions: a.actions, contains_email: !!a.has_email, contains_ip: !!a.has_ip };
    } catch (e) {
      out.audit_log = { unreadable: String(e.code || e.message).slice(0, 60) };
    }
  } else out.audit_log = "no table (database copy of the audit log is off)";
  return out;
}
const isGone = (l) => l.auth_users === 0 && l.auth_identities === 0 && l.auth_sessions === 0 && l.auth_refresh_tokens === 0 && l.public_rows === 0 && l.storage_objects === 0;
async function snapshot(db, u) {
  const l = await leftovers(db, u.id, u.email);
  const names = (await db.query("SELECT name FROM storage.objects WHERE bucket_id = $1 AND owner_id = $2 ORDER BY name", [BUCKET, u.id])).rows.map((r) => r.name);
  return JSON.stringify({ users: l.auth_users, rows: l.public_rows, files: names });
}

const decode = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString("utf8"));

// ================================================================ steps
const steps = {
  async preflight() {
    const db = await connect({ readOnly: true });
    const p = (await db.query(sqlFile("checks/pilot_preflight.sql"))).rows[0].preflight;
    await db.end();
    note("project", { server_version: p.server_version, current_user: p.current_user, storage_objects_owner: p.storage_objects_owner, roles: p.roles, buckets: p.storage_buckets });
    check("storage.objects: the migration role may create triggers on it", p.storage_objects_trigger_privilege === true);
    check("storage.objects: the migration role may read it", p.storage_objects_select_privilege === true);
    check("storage.objects has owner_id (text)", p.storage_objects_owner_id === true && p.storage_objects_owner_id_type === "text");
    check("storage.foldername(text) exists", p.storage_foldername === true);
    check("auth.users may be referenced (foreign keys of 0001…)", p.auth_users_references_privilege === true);
    check("roles anon, authenticated, service_role, supabase_auth_admin, supabase_storage_admin exist", Object.values(p.roles).every(Boolean));
    check("uuid-ossp is available", p.uuid_ossp_available === true);
    check("no user except pilot test accounts", p.auth_users_not_pilot === 0, { auth_users: p.auth_users });
    check("empty project, or already marked as the pilot", p.public_tables === 0 || p.pilot_marker === true, { public_tables: p.public_tables, pilot_marker: p.pilot_marker });
    note("storage.objects before AYRA", { triggers: p.storage_objects_triggers, policies: p.storage_objects_policies, objects: p.storage_objects });
    note("auth.audit_log_entries table present", { present: p.audit_log_entries_table });
    finish();
  },

  async "init-marker"() {
    const db = await connect();
    const p = (await db.query(sqlFile("checks/pilot_preflight.sql"))).rows[0].preflight;
    if (p.pilot_marker) {
      await requireMarker(db);
      check("already marked as the pilot", true);
      await db.end();
      return finish();
    }
    if (p.public_tables !== 0 || p.auth_users_not_pilot !== 0) {
      check("the project is empty (no public table, no other user)", false, { public_tables: p.public_tables, auth_users_not_pilot: p.auth_users_not_pilot });
      await db.end();
      return finish();
    }
    await db.query(`BEGIN;
      CREATE TABLE public.ayra_pilot_marker (project_ref TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE public.ayra_pilot_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
      ALTER TABLE public.ayra_pilot_marker ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.ayra_pilot_migrations ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.ayra_pilot_marker, public.ayra_pilot_migrations FROM PUBLIC, anon, authenticated, service_role;
      COMMIT;`);
    await db.query("INSERT INTO public.ayra_pilot_marker (project_ref) VALUES ($1)", [T.ref]);
    await requireMarker(db);
    check("the project is marked as the pilot", true);
    await db.end();
    finish();
  },

  async migrate() {
    const db = await connect();
    await requireMarker(db);
    const files = readdirSync("supabase/migrations").filter((f) => /^\d{4}_.+\.sql$/.test(f) && !f.endsWith(".down.sql")).sort();
    const done = new Set((await db.query("SELECT name FROM public.ayra_pilot_migrations")).rows.map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      const t0 = Date.now();
      noticeContext = f;
      try {
        // each file manages its own transaction (BEGIN … COMMIT); a failure stops here, nothing later is applied
        await db.query(readFileSync(path.join("supabase/migrations", f), "utf8"));
        await db.query("INSERT INTO public.ayra_pilot_migrations (name) VALUES ($1)", [f]);
        check(`applied ${f}`, true, { ms: Date.now() - t0 });
      } catch (e) {
        await db.query("ROLLBACK").catch(() => undefined);
        check(`applied ${f}`, false, { error: { code: e.code ?? null, message: String(e.message).slice(0, 200) } });
        break;
      }
    }
    noticeContext = null;
    await db.end();
    finish();
  },

  async "check-schema"() {
    const db = await connect({ readOnly: true });
    await requireMarker(db);
    const r = (await db.query(sqlFile("checks/pilot_0023_hosted.sql"))).rows[0].after_0023;
    await db.end();
    check("guard trigger on storage.objects is installed and enabled", r.storage_trigger_ok === true);
    check("every user table has its guard", Array.isArray(r.guard_missing) && r.guard_missing.length === 0, { user_tables: r.user_tables, missing: r.guard_missing });
    check("guards run as their owner (SECURITY DEFINER)", r.guards_security_definer_ok === true);
    check("the owner of 0023's functions can read storage.objects", r.owner_reads_storage_objects_ok === true, { owners: [...new Set(Object.values(r.function_owners || {}))] });
    check("only service_role calls the deletion steps", r.service_role_steps_ok === true && r.api_roles_no_execute_ok === true);
    check("the deletion tables are closed to every API role", r.tables_closed_ok === true);
    check("cloud_sync_enabled() closes writes during a deletion", r.cloud_sync_closes_ok === true);
    check("0005 Storage policies and the private bucket are in place", r.bucket_ok === true && r.storage_policies_0005.length === 3);
    note("the hook function exists (the hook stays OFF in the dashboard)", { present: r.hook_function_present });
    finish();
  },

  async race() {
    const only = opt("--only", null);
    if (only !== null && only !== "P2.2") {
      console.error("REFUSED --only takes P2.2");
      process.exit(2);
    }
    const db = await connect();
    await requireMarker(db);
    const big = fileBytes(4.5 * 1024 * 1024); // the bucket allows 5 MB: long enough for the bytes to be written after the check
    let A0 = null;
    if (only === null) {

    // P2.0 control: an ordinary upload lands (row, owner_id = the uploader)
    A0 = await newUser(db, "race0");
    const s0 = await signIn(A0);
    const up0 = await upload(s0.client, A0, "plain");
    const owner0 = (await db.query("SELECT owner_id FROM storage.objects WHERE bucket_id = $1 AND name = $2", [BUCKET, `${A0.id}/plain.webp`])).rows[0]?.owner_id;
    check("P2.0 an ordinary upload lands, owner_id = the uploader", up0.ok && owner0 === A0.id, { error: up0.error });

    // P2.1 the upload passed its check, its bytes are being written, THEN the deletion starts: the final insert is refused
    {
      const A = await newUser(db, "race1");
      const s = await signIn(A);
      const key = await lockKey(db, A.id);
      const hold = await connect();
      await hold.query("BEGIN");
      await hold.query("SELECT pg_advisory_xact_lock($1::bigint)", [key]); // stands for a deletion that is about to start
      const up = upload(s.client, A, "inflight", big);
      const probeWaits = await waitWaiters(db, key, 1, 20_000); // the Storage server's permission check reached our trigger
      const beginner = await connect();
      const begin = beginner.query("SELECT public.account_deletion_begin($1) AS r", [A.id]);
      const beginQueued = await waitWaiters(db, key, 2, 10_000); // the request queues behind the check
      await hold.query("COMMIT"); // the check goes first (passes), then the request; the bytes are written meanwhile
      const begun = (await begin).rows[0].r;
      const res = await up;
      const landed = await rowExists(db, `${A.id}/inflight.webp`);
      check("P2.1 the Storage check reached the guard before the bytes (probe seen waiting)", probeWaits);
      check("P2.1 the deletion request queued behind it", beginQueued, { begin: begun?.state ?? null });
      check("P2.1 the upload finishing after the request is refused; no row", !res.ok && !landed, { upload_error: res.error });
      note("P2.1 what the client saw", { error: res.error });
      await hold.end();
      await beginner.end();
      await db.query("SELECT public.account_deletion_manifest($1)", [A.id]);
      await db.query("SELECT public.account_deletion_ready($1)", [A.id]);
      const del = await service().auth.admin.deleteUser(A.id);
      check("P2.1 the account is then deleted (no file owned)", !del.error, { error: errInfo(del.error) });
    }
    }

    // P2.2 the final insert arrives between ready and the auth user's deletion: refused.
    //   Order, fixed by the account lock (never by timing): (1) the Storage check passes BEFORE the deletion starts; (2) one
    //   transaction takes the lock and runs begin → manifest → ready, and keeps the lock open; (3) the upload's FINAL insert
    //   is then seen waiting on that lock — after ready, before the auth user's deletion; (4) commit → the insert reads the
    //   committed «files_deleted» and is refused; (5) only then the auth user is deleted. Every step is stamped; the lock
    //   picture at (3) is kept as evidence.
    await (async () => {
      const t0 = Date.now();
      const timeline = [];
      const mark = (event, extra = {}) => timeline.push({ t_ms: Date.now() - t0, event, ...extra });
      const A = await newUser(db, "race2");
      const s = await signIn(A);
      const key = await lockKey(db, A.id);
      const hold = await connect();
      const deletionTx = await connect();
      const ours = {
        [(await hold.query("SELECT pg_backend_pid() p")).rows[0].p]: "test: holds the lock (stands for nothing yet)",
        [(await deletionTx.query("SELECT pg_backend_pid() p")).rows[0].p]: "deletion transaction (begin → manifest → ready)",
      };
      await hold.query("BEGIN");
      await hold.query("SELECT pg_advisory_xact_lock($1::bigint)", [key]);
      mark("test holds the account lock");
      let settled = null;
      const up = upload(s.client, A, "late", big).then((r) => { settled = Date.now() - t0; return r; });
      const probeWaits = await waitWaiters(db, key, 1, 20_000);
      mark("(1) the Storage check waits on the lock", { seen: probeWaits });
      // the deletion transaction queues BEHIND the check: the check passes first, then the deletion takes the lock and keeps it
      await deletionTx.query("BEGIN");
      const begin = deletionTx.query("SELECT public.account_deletion_begin($1) ->> 'state' AS s", [A.id]);
      const beginQueued = await waitWaiters(db, key, 2, 10_000);
      mark("the deletion queued behind the check", { seen: beginQueued });
      await hold.query("COMMIT");
      mark("test releases the lock: the check goes first (passes), then the deletion");
      const begun = (await begin).rows[0].s;
      mark("(2) begin returned inside the deletion transaction", { state: begun, upload_settled: settled !== null });
      const manifest = (await deletionTx.query("SELECT (public.account_deletion_manifest($1) ->> 'pendingCount')::int AS n", [A.id])).rows[0].n;
      const ready = (await deletionTx.query("SELECT public.account_deletion_ready($1) ->> 'state' AS s", [A.id])).rows[0].s;
      mark("(2) manifest and ready returned; the transaction still holds the lock", { pending: manifest, ready, upload_settled: settled !== null });
      const settledBeforeReady = settled !== null;
      const finalWaits = await waitWaiters(db, key, 1, 60_000);
      const picture = await lockPicture(db, key, ours);
      // taken NOW: the upload must not have answered while its insert waits, and the waiter must be the Storage server
      const settledAtWait = settled !== null;
      const storageWaits = picture.some((x) => !x.granted && x.who === "storage server");
      mark("(3) the upload's final insert is seen waiting on the lock (after ready, before the auth deletion)", { seen: finalWaits, storage_waits: storageWaits, upload_settled: settledAtWait });
      await deletionTx.query("COMMIT");
      mark("(4) the deletion transaction commits (files_deleted)");
      const res = await up;
      mark("(4) the upload answered", { ok: res.ok, error: res.error });
      const landed = await rowExists(db, `${A.id}/late.webp`);
      const del = await service().auth.admin.deleteUser(A.id);
      mark("(5) the auth user deleted", { error: errInfo(del.error) });
      note("P2.2 timeline", { timeline });
      note("P2.2 lock picture at step (3)", { locks: picture });
      const reproduced = probeWaits && beginQueued && begun === "requested" && ready === "files_deleted" && !settledBeforeReady && finalWaits && storageWaits && !settledAtWait;
      if (!reproduced) {
        // honest: the order was not reached on the hosted project — never reported as P2.2 (and never as P2.1 either)
        note("P2.2 NOT REPRODUCED — the order was not reached", { probeWaits, beginQueued, begun, ready, settledBeforeReady, finalWaits, storageWaits, settledAtWait });
        check("P2.2 order reached (NOT REPRODUCED — see the note)", false);
      } else {
        check("P2.2 (1) the Storage check passed before the deletion started (seen waiting, queued ahead)", probeWaits && beginQueued);
        check("P2.2 (2) begin → manifest → ready in one transaction holding the lock", begun === "requested" && manifest === 0 && ready === "files_deleted");
        check("P2.2 (3) the final insert waited on the lock after ready (the upload had not answered)", finalWaits && storageWaits && !settledBeforeReady && !settledAtWait,
          { waiting: picture.filter((x) => !x.granted).map((x) => x.who) });
        check("P2.2 (4) refused after the commit; no row", !res.ok && !landed, { upload_error: res.error });
      }
      check("P2.2 (5) the account is then deleted", !del.error, { error: errInfo(del.error) });
      await hold.end();
      await deletionTx.end();
      // P2.4 after the deletion, with the still valid old token: refused
      const after = await upload(s.client, A, "after");
      check("P2.4 an upload with the deleted account's old token is refused; no row", !after.ok && !(await rowExists(db, `${A.id}/after.webp`)), { error: after.error });
    })();
    if (only === "P2.2") {
      await db.end();
      return finish();
    }

    // P2.3 uploads after the request: between the request and the list, between the list and ready
    {
      const A = await newUser(db, "race3");
      const s = await signIn(A);
      await db.query("SELECT public.account_deletion_begin($1)", [A.id]);
      const a = await upload(s.client, A, "after_begin");
      await db.query("SELECT public.account_deletion_manifest($1)", [A.id]);
      const b = await upload(s.client, A, "after_list");
      check("P2.3 uploads after the request and after the list are refused; no rows",
        !a.ok && !b.ok && !(await rowExists(db, `${A.id}/after_begin.webp`)) && !(await rowExists(db, `${A.id}/after_list.webp`)), { errors: [a.error, b.error] });
      await db.query("SELECT public.account_deletion_ready($1)", [A.id]);
      await service().auth.admin.deleteUser(A.id);
    }

    // P3 nothing reachable is left of the refused uploads (the bytes themselves: the Storage server's own cleanup, see the plan)
    for (const name of ["inflight", "late", "after", "after_begin", "after_list"]) {
      const n = Number((await db.query("SELECT count(*) n FROM storage.objects WHERE bucket_id = $1 AND name LIKE $2", [BUCKET, `%/${name}.webp`])).rows[0].n);
      check(`P3 no metadata row for the refused «${name}»`, n === 0);
    }
    // the P2.0 control's teardown: its file is removed with the service key (the person may not remove a fresh file
    // without a journal row: 0005's orphan_min_age_hours), checked gone, and only then its auth user is deleted (Supabase
    // Auth would delete a user that still owns files and leave them behind)
    const rm0 = await service().storage.from(BUCKET).remove([`${A0.id}/plain.webp`]);
    const gone0 = !(await rowExists(db, `${A0.id}/plain.webp`));
    check("teardown: the P2.0 control's file removed through the Storage API", !rm0.error && gone0, { error: errInfo(rm0.error) });
    if (gone0) await service().auth.admin.deleteUser(A0.id);
    await db.end();
    finish();
  },

  async "auth-after-delete"() {
    const db = await connect();
    await requireMarker(db);
    const A = await newUser(db, "authdel", { cloud: false });
    const s = await signIn(A);
    const del = await service().auth.admin.deleteUser(A.id);
    check("deleteUser of an account without files succeeds", !del.error, { error: errInfo(del.error) });
    const gu = await anon().auth.getUser(s.session.access_token);
    check("getUser with the old access token: no user, user_not_found (the app's other-device detection relies on it)",
      !gu.data.user && (gu.error?.code === "user_not_found" || /sub claim in JWT does not exist/i.test(gu.error?.message || "")), { got: errInfo(gu.error) });
    const c = anon();
    const rf = await c.auth.refreshSession({ refresh_token: s.session.refresh_token });
    check("the old refresh token no longer works", !rf.data.session, { got: errInfo(rf.error) });
    const si = await anon().auth.signInWithPassword({ email: A.email, password: A.password });
    check("signing in again is refused", !si.data.session, { got: errInfo(si.error) });
    note("the access token stays valid for the database until it expires (Auth docs); AYRA's guard: rows need auth.users (FK), files need cloud_sync", {});
    await db.end();
    finish();
  },

  async amr() {
    // what the auth server writes into the token's amr for each way of signing in (P5 found: a recovery link is «otp» like
    // a magic link, so since the P5 remediation the app never takes a sign-in as a proof — see «reauth»)
    const newestAuthTime = (t) => Math.max(...(decode(t).amr || []).map((a) => a.timestamp).filter((x) => typeof x === "number"));
    const db = await connect();
    await requireMarker(db);
    const now = () => Math.floor(Date.now() / 1000);
    const show = (t) => (decode(t).amr || []).map((a) => ({ method: a.method, age_s: now() - a.timestamp }));
    const admin = service().auth.admin;
    const cases = [];

    const signupEmail = `${EMAIL_PREFIX}${run}-signup-${randomBytes(3).toString("hex")}@example.com`;
    const signupPw = randomBytes(18).toString("base64url");
    const gl = await admin.generateLink({ type: "signup", email: signupEmail, password: signupPw });
    if (gl.data?.user) saveUser({ id: gl.data.user.id, email: signupEmail, password: signupPw, role: "signup" });
    const vs = gl.data?.properties?.hashed_token ? await anon().auth.verifyOtp({ token_hash: gl.data.properties.hashed_token, type: "signup" }) : { error: gl.error };
    cases.push(["email/signup (confirming the sign-up link)", vs.data?.session?.access_token, vs.error, true]);

    const U = await newUser(db, "amr", { cloud: false });
    const pw = await anon().auth.signInWithPassword({ email: U.email, password: U.password });
    cases.push(["password", pw.data?.session?.access_token, pw.error, true]);

    const ml = await admin.generateLink({ type: "magiclink", email: U.email });
    const vo = ml.data?.properties?.email_otp ? await anon().auth.verifyOtp({ email: U.email, token: ml.data.properties.email_otp, type: "email" }) : { error: ml.error };
    cases.push(["e-mail code (OTP)", vo.data?.session?.access_token, vo.error, true]);

    const ml2 = await admin.generateLink({ type: "magiclink", email: U.email });
    const vm = ml2.data?.properties?.hashed_token ? await anon().auth.verifyOtp({ token_hash: ml2.data.properties.hashed_token, type: "magiclink" }) : { error: ml2.error };
    cases.push(["magic link", vm.data?.session?.access_token, vm.error, true]);

    const rl = await admin.generateLink({ type: "recovery", email: U.email });
    const vr = rl.data?.properties?.hashed_token ? await anon().auth.verifyOtp({ token_hash: rl.data.properties.hashed_token, type: "recovery" }) : { error: rl.error };
    cases.push(["recovery link (must NOT count)", vr.data?.session?.access_token, vr.error, false]);

    for (const [, token] of cases) if (token) secrets.add(token);
    for (const [name, token, error] of cases) {
      if (!token) {
        check(`amr: ${name} — a session was issued`, false, { error: errInfo(error) });
        continue;
      }
      note(`amr: ${name}`, { amr: show(token) });
    }

    // refresh: the sign-in time the app reads must stay the sign-in's, never the refresh's
    if (pw.data?.session) {
      const before = newestAuthTime(pw.data.session.access_token);
      await new Promise((r) => setTimeout(r, 3000));
      const c = anon();
      const rf = await c.auth.refreshSession({ refresh_token: pw.data.session.refresh_token });
      const token = rf.data?.session?.access_token;
      if (token) secrets.add(token);
      if (!token) check("refresh issued a token", false, { error: errInfo(rf.error) });
      else {
        note("amr after a refresh", { amr: show(token) });
        const after = newestAuthTime(token);
        check("after a refresh the amr keeps the ORIGINAL sign-in time (a refresh is not a sign-in)", Number.isFinite(after) && Math.abs(after - before) <= 1, { moved_s: after - before });
      }
    }
    await db.end();
    finish();
  },

  async reauth() {
    // P5b — the deletion's proof made now, through the app's own handler and auth checks (lib/account-deletion), against
    // the pilot's Auth. The deletion never starts: account_deletion_begin is answered «stop» here, so «reached begin» means
    // «the proof was accepted». The challenge (0024) is the database's when the pilot has 0024, else an in-memory stand-in
    // with the same limits (0024 is not applied to the pilot without the owner's word). A letter is not sent: the Free
    // project's mailer only writes to the team's addresses — the same one-time code is made by the admin API instead.
    const { handleAccountDeletion } = await import("../../lib/account-deletion/handler.ts");
    const { authProofs } = await import("../../lib/account-deletion/auth-proofs.ts");
    const { createRateLimiter } = await import("../../lib/game-server/rate-limit.ts");
    const db = await connect();
    await requireMarker(db);
    const has0024 = (await db.query("SELECT to_regprocedure('public.account_deletion_challenge_issue(uuid)') IS NOT NULL AS ok")).rows[0].ok;
    note("the challenge store", { store: has0024 ? "the pilot database (0024)" : "in-memory stand-in (0024 not on the pilot)" });
    let clock = Date.now();
    const mem = new Map();
    const uuidOf = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    const memRpc = (fn, u, challenge) => {
      const c = mem.get(u);
      if (fn === "account_deletion_challenge_issue") {
        if (c && c.issuedAt > clock - 60_000) return { data: null, error: { message: "account_deletion_challenge_too_soon" } };
        mem.set(u, { id: randomBytes(16).toString("hex"), issuedAt: clock, expiresAt: clock + 600_000, tries: 0, used: false });
        return { data: { expiresInSec: 600, maxTries: 5 }, error: null };
      }
      if (fn === "account_deletion_challenge_try") {
        if (!c) return { data: { ok: false, reason: "none" }, error: null };
        if (c.used) return { data: { ok: false, reason: "used" }, error: null };
        if (c.expiresAt <= clock) return { data: { ok: false, reason: "expired" }, error: null };
        if (c.tries >= 5) return { data: { ok: false, reason: "too_many" }, error: null };
        c.tries++;
        return { data: { ok: true, tryNo: c.tries, challengeId: uuidOf(c.id) }, error: null };
      }
      if (fn === "account_deletion_challenge_use") {
        if (!c || uuidOf(c.id) !== challenge || c.used || c.expiresAt <= clock || c.tries < 1 || c.tries > 5) return { data: false, error: null };
        c.used = true;
        return { data: true, error: null };
      }
      return null;
    };
    const svc = service();
    const admin = svc.auth.admin;
    const proofs = authProofs(T.url, T.anonKey);
    const letters = new Map(); // e-mail -> the code the admin API made (stands for the letter)
    const counters = { verifyCode: 0 };
    let reached = false;
    const deps = (token) => ({
      enabled: true,
      // the auth server checks the session's own token, as the route does
      getUser: async () => {
        const { data, error } = await anon().auth.getUser(token);
        return error || !data.user ? null : { id: data.user.id, email: data.user.email ?? null };
      },
      verifyPassword: proofs.verifyPassword,
      sendCode: async (email) => {
        const { data, error } = await admin.generateLink({ type: "magiclink", email });
        if (error || !data?.properties?.email_otp) return { error: "failed" };
        secrets.add(data.properties.email_otp);
        letters.set(email, data.properties.email_otp);
        return { error: null };
      },
      verifyCode: async (email, code) => {
        counters.verifyCode++;
        return proofs.verifyCode(email, code);
      },
      rpc: async (fn, args) => {
        if (fn === "account_deletion_begin") {
          reached = true; // the proof was accepted; the deletion itself is not part of this step
          return { data: null, error: { message: "pilot_stop_before_begin" } };
        }
        if (!has0024 && fn.startsWith("account_deletion_challenge_")) return memRpc(fn, String(args.p_user), args.p_challenge);
        const { data, error } = await svc.rpc(fn, args);
        return { data, error: error ? { code: error.code, message: error.message } : null };
      },
      removeFiles: async () => ({ removed: [], error: "not_in_this_step" }),
      signOutOthers: async () => ({ error: "not_in_this_step" }),
      deleteAuthUser: async () => ({ error: "not_in_this_step" }),
      limiter: createRateLimiter({ limit: 1000, windowMs: 60_000 }),
      now: () => clock,
    });
    const call = async (token, body) => {
      reached = false;
      const r = await handleAccountDeletion(new Request("http://pilot/api/account/delete", { method: "POST", body: JSON.stringify(body) }), deps(token));
      return { status: r.status, error: r.body.error ?? null, reached };
    };
    const word = { confirm: "DELETE" };
    const sessionsOf = async (id) => Number((await db.query("SELECT count(*) n FROM auth.sessions WHERE user_id = $1", [id])).rows[0].n);
    const refused = (r, error) => r.status === 403 && r.error === error && !r.reached;

    const U = await newUser(db, "reauth", { cloud: false });
    const V = await newUser(db, "reauthb", { cloud: false });
    const pw = await signIn(U);

    // 1. no proof — whatever the session: a password sign-in a second ago, after a refresh, a magic link, a recovery link
    let r = await call(pw.session.access_token, word);
    check("P5b.1 a password sign-in a moment ago, no proof: refused (reauth_required)", refused(r, "reauth_required"), r);
    const rf = await anon().auth.refreshSession({ refresh_token: pw.session.refresh_token });
    if (rf.data?.session) secrets.add(rf.data.session.access_token), secrets.add(rf.data.session.refresh_token);
    r = rf.data?.session ? await call(rf.data.session.access_token, word) : { status: null, error: errInfo(rf.error), reached: false };
    check("P5b.1 after token_refresh, no proof: refused", refused(r, "reauth_required"), r);
    const ml = await admin.generateLink({ type: "magiclink", email: U.email });
    const vm = await anon().auth.verifyOtp({ token_hash: ml.data?.properties?.hashed_token, type: "magiclink" });
    if (vm.data?.session) secrets.add(vm.data.session.access_token), secrets.add(vm.data.session.refresh_token);
    r = vm.data?.session ? await call(vm.data.session.access_token, word) : { status: null, error: errInfo(vm.error), reached: false };
    check("P5b.1 a magic-link session, no proof: refused", refused(r, "reauth_required"), r);
    const rl = await admin.generateLink({ type: "recovery", email: U.email });
    const vr = await anon().auth.verifyOtp({ token_hash: rl.data?.properties?.hashed_token, type: "recovery" });
    if (vr.data?.session) secrets.add(vr.data.session.access_token), secrets.add(vr.data.session.refresh_token);
    r = vr.data?.session ? await call(vr.data.session.access_token, word) : { status: null, error: errInfo(vr.error), reached: false };
    check("P5b.1 a recovery-link session, no proof: refused", refused(r, "reauth_required"), r);

    // 2. the password, checked by the pilot's Auth
    r = await call(pw.session.access_token, { ...word, password: "not-the-password" });
    check("P5b.2 a wrong password: refused", refused(r, "wrong_password"), r);
    const before = await sessionsOf(U.id);
    r = await call(pw.session.access_token, { ...word, password: U.password });
    check("P5b.2 the right password: accepted (the deletion would start)", r.reached, r);
    check("P5b.2 the password check keeps no session", (await sessionsOf(U.id)) === before, { sessions_before: before, after: await sessionsOf(U.id) });

    // 3. the one-time code: challenge → code → the pilot's Auth checks it → accepted once
    r = await call(pw.session.access_token, { ...word, code: "123456" });
    check("P5b.3 a code without a challenge of the deletion: refused, not even checked", refused(r, "code_required") && counters.verifyCode === 0, r);
    let sent = await call(pw.session.access_token, { ...word, action: "send_code" });
    check("P5b.3 a code is made for the account (the letter)", sent.status === 200 && letters.has(U.email), sent);
    const codeU = letters.get(U.email);
    r = await call(pw.session.access_token, { ...word, code: codeU === "000000" ? "111111" : "000000" });
    check("P5b.3 a wrong code: refused by the pilot's Auth", refused(r, "code_invalid"), r);
    const beforeCode = await sessionsOf(U.id);
    r = await call(pw.session.access_token, { ...word, code: codeU });
    check("P5b.3 the right code: accepted (the deletion would start)", r.reached, r);
    check("P5b.3 the code check keeps no session", (await sessionsOf(U.id)) === beforeCode, { sessions_before: beforeCode, after: await sessionsOf(U.id) });

    // 4. reused: with the spent challenge, and with a new challenge (the auth server refuses the used code itself)
    r = await call(pw.session.access_token, { ...word, code: codeU });
    check("P5b.4 the same code again: refused (the challenge is spent)", refused(r, "code_used"), r);
    clock += 61_000;
    if (has0024) await db.query("UPDATE public.account_deletion_challenges SET issued_at = issued_at - interval '61 seconds' WHERE user_id = $1", [U.id]);
    sent = await call(pw.session.access_token, { ...word, action: "send_code" });
    const verifiesBefore = counters.verifyCode;
    r = await call(pw.session.access_token, { ...word, code: codeU });
    check("P5b.4 the used code with a new challenge: refused by the pilot's Auth (single-use there)", sent.status === 200 && refused(r, "code_invalid") && counters.verifyCode === verifiesBefore + 1, r);

    // 5. another account's code
    await deps(null).sendCode(V.email);
    r = await call(pw.session.access_token, { ...word, code: letters.get(V.email) });
    check("P5b.5 another account's valid code: refused", refused(r, "code_invalid"), r);

    // 6. an expired challenge: refused before the auth server sees the code
    clock += 61_000;
    if (has0024) await db.query("UPDATE public.account_deletion_challenges SET issued_at = issued_at - interval '61 seconds' WHERE user_id = $1", [U.id]);
    await call(pw.session.access_token, { ...word, action: "send_code" });
    const fresh = letters.get(U.email);
    clock += 600_000;
    if (has0024) await db.query("UPDATE public.account_deletion_challenges SET issued_at = now() - interval '11 minutes', expires_at = now() - interval '1 minute' WHERE user_id = $1", [U.id]);
    const v0 = counters.verifyCode;
    r = await call(pw.session.access_token, { ...word, code: fresh });
    check("P5b.6 an expired challenge: refused, the code not checked", refused(r, "code_expired") && counters.verifyCode === v0, r);

    // 7. what a recovery letter's code is to the auth server (observed): it proves the inbox like any letter's code, but only
    //    inside an open challenge of the deletion
    clock += 61_000;
    if (has0024) await db.query("UPDATE public.account_deletion_challenges SET issued_at = now() - interval '20 minutes', expires_at = now() + interval '5 minutes' WHERE user_id = $1", [U.id]);
    await call(pw.session.access_token, { ...word, action: "send_code" });
    const rec = await admin.generateLink({ type: "recovery", email: U.email });
    if (rec.data?.properties?.email_otp) secrets.add(rec.data.properties.email_otp);
    r = await call(pw.session.access_token, { ...word, code: rec.data?.properties?.email_otp ?? "" });
    note("P5b.7 a recovery letter's code inside an open challenge", { accepted: r.reached, answer: r.error });

    if (has0024) {
      // the checks below need the pilot's own challenge store (0024); with the stand-in they are not run
      const token = pw.session.access_token;
      const row = async (id) => (await db.query("SELECT challenge_id::text AS id, tries, used_at IS NOT NULL AS used, expires_at > now() AS open FROM public.account_deletion_challenges WHERE user_id = $1", [id])).rows[0] ?? null;
      // a new challenge now (the last one moved past the resend minute, as the clock would)
      const fresh = async (u = U, tok = token) => {
        clock += 61_000;
        await db.query("UPDATE public.account_deletion_challenges SET issued_at = now() - interval '2 minutes', expires_at = now() + interval '8 minutes' WHERE user_id = $1", [u.id]);
        return call(tok, { ...word, action: "send_code" });
      };
      const svcRpc = async (fn, args) => {
        const { data, error } = await svc.rpc(fn, args);
        return { data, error: error ? { code: error.code ?? null, message: String(error.message).slice(0, 80) } : null };
      };

      // 8. the store is the pilot's database: the route spends exactly the id the database answered
      await fresh();
      const r8 = await row(U.id);
      const seen = [];
      const spyDeps = (tok) => {
        const d = deps(tok);
        const base = d.rpc;
        return { ...d, rpc: async (fn, args) => { if (fn === "account_deletion_challenge_use") seen.push(args.p_challenge); return base(fn, args); } };
      };
      reached = false;
      await handleAccountDeletion(new Request("http://pilot/x", { method: "POST", body: JSON.stringify({ ...word, code: letters.get(U.email), challengeId: "00000000-0000-4000-8000-000000000000" }) }), spyDeps(token));
      const r8after = await row(U.id);
      check("P5b.8 the challenge lives in the pilot's database; the route spent the id it answered (not the request's)",
        r8 !== null && /^[0-9a-f-]{36}$/.test(r8.id) && seen.length === 1 && seen[0] === r8.id && reached && r8after.used && r8after.tries === 1,
        { db_row: !!r8, used_id_matches: seen[0] === r8?.id, request_id_ignored: seen[0] !== "00000000-0000-4000-8000-000000000000", reached });

      // 9. a challenge opened again while the code is being checked: the old try spends nothing; the new one is untouched
      await fresh();
      const c9 = letters.get(U.email);
      const old9 = (await row(U.id)).id;
      const replacing = {
        ...deps(token),
        verifyCode: async (email, code) => {
          counters.verifyCode++;
          const res = await proofs.verifyCode(email, code); // the pilot's Auth accepts the code…
          // …and meanwhile another tab opens a new challenge in the pilot's database
          await db.query("UPDATE public.account_deletion_challenges SET issued_at = now() - interval '2 minutes' WHERE user_id = $1", [U.id]);
          await svcRpc("account_deletion_challenge_issue", { p_user: U.id });
          return res;
        },
      };
      reached = false;
      const r9 = await handleAccountDeletion(new Request("http://pilot/x", { method: "POST", body: JSON.stringify({ ...word, code: c9 }) }), replacing);
      const new9 = await row(U.id);
      check("P5b.9 a challenge replaced during the check: the code (accepted by Auth) spends nothing; the new challenge untouched",
        r9.status === 403 && r9.body.error === "code_used" && !reached && new9.id !== old9 && !new9.used && new9.tries === 0,
        { answer: r9.body.error, new_id: new9.id !== old9, new_used: new9.used, new_tries: new9.tries });

      // 10. concurrent use: (a) one real code by two requests at once — one passes; (b) one challenge spent by 5 calls at
      //     once in the pilot's PostgreSQL — exactly one
      await fresh();
      const c10 = letters.get(U.email);
      const both = await Promise.all([0, 1].map(async () => {
        let got = false;
        const d = deps(token);
        const base = d.rpc;
        const res = await handleAccountDeletion(new Request("http://pilot/x", { method: "POST", body: JSON.stringify({ ...word, code: c10 }) }),
          { ...d, rpc: async (fn, args) => (fn === "account_deletion_begin" ? ((got = true), { data: null, error: { message: "pilot_stop_before_begin" } }) : base(fn, args)) });
        return { reached: got, error: res.body.error ?? null };
      }));
      check("P5b.10a one code by two requests at once: exactly one passes", both.filter((x) => x.reached).length === 1, { answers: both });
      await fresh();
      const id10 = (await svcRpc("account_deletion_challenge_try", { p_user: U.id })).data?.challengeId;
      const uses = await Promise.all([1, 2, 3, 4, 5].map(() => svcRpc("account_deletion_challenge_use", { p_user: U.id, p_challenge: id10 })));
      check("P5b.10b one challenge, 5 uses at once in the pilot's PostgreSQL: exactly one", uses.filter((x) => x.data === true).length === 1 && uses.every((x) => !x.error),
        { true: uses.filter((x) => x.data === true).length, false: uses.filter((x) => x.data === false).length });

      // 11. the wrong user: U's challenge id never spends V's challenge; U's code with V's session is refused
      const pv = await signIn(V);
      await fresh(V, pv.session.access_token);
      await fresh();
      const idU = (await svcRpc("account_deletion_challenge_try", { p_user: U.id })).data?.challengeId;
      const cross = await svcRpc("account_deletion_challenge_use", { p_user: V.id, p_challenge: idU });
      r = await call(pv.session.access_token, { ...word, code: letters.get(U.email) });
      const vRow = await row(V.id);
      check("P5b.11 the wrong user: another account's challenge id spends nothing; its code with this session is refused",
        cross.data === false && refused(r, "code_invalid") && !vRow.used, { cross_use: cross.data, answer: r.error, v_used: vRow.used });

      // 12. five tries: five wrong codes, then even the right one is refused — and not shown to Auth
      await fresh();
      const c12 = letters.get(U.email);
      const wrong = c12 === "000000" ? "111111" : "000000";
      const five = [];
      for (let i = 0; i < 5; i++) five.push((await call(token, { ...word, code: wrong })).error);
      const v12 = counters.verifyCode;
      r = await call(token, { ...word, code: c12 });
      check("P5b.12 five wrong codes, then the right one: code_too_many, Auth not asked", five.every((e) => e === "code_invalid") && refused(r, "code_too_many") && counters.verifyCode === v12 && (await row(U.id)).tries === 5,
        { five, sixth: r.error });

      // 13. fail-closed: the database and the auth server failing (simulated by wrapping the real deps) — never a pass
      await fresh();
      const c13 = letters.get(U.email);
      const failing = (over) => ({ ...deps(token), ...over });
      const run13 = async (d, body) => {
        let got = false;
        const base = d.rpc;
        const res = await handleAccountDeletion(new Request("http://pilot/x", { method: "POST", body: JSON.stringify(body) }),
          { ...d, rpc: async (fn, args) => (fn === "account_deletion_begin" ? ((got = true), { data: null, error: { message: "stop" } }) : base(fn, args)) });
        return { status: res.status, error: res.body.error ?? null, reached: got };
      };
      const dbDown = await run13(failing({ rpc: async (fn, args) => (fn === "account_deletion_challenge_try" ? { data: null, error: { message: "connection lost" } } : deps(token).rpc(fn, args)) }), { ...word, code: c13 });
      const useDown = await run13(failing({ rpc: async (fn, args) => (fn === "account_deletion_challenge_use" ? { data: null, error: { message: "connection lost" } } : deps(token).rpc(fn, args)) }), { ...word, code: c13 });
      // the auth server unreachable: a closed local port and a made-up key (no real key goes anywhere). A made-up key at the
      // pilot's own address is NOT an Auth failure: the gateway lets /auth/v1/verify through with any key or none (the
      // letters' links call it directly) — observed below
      const deaf = authProofs("http://127.0.0.1:9", "sb_publishable_pilot_unknown_key_000000");
      const verifyNoKey = await fetch(`${T.url}/auth/v1/verify`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "nobody@example.com", token: "000000", type: "email" }) });
      const settingsNoKey = await fetch(`${T.url}/auth/v1/settings`);
      note("P5b.13 the gateway and keys (observed)", { verify_without_key: verifyNoKey.status, settings_without_key: settingsNoKey.status });
      await fresh();
      const authDownCode = await run13(failing({ verifyCode: deaf.verifyCode }), { ...word, code: letters.get(U.email) });
      const authDownPw = await run13(failing({ verifyPassword: deaf.verifyPassword }), { ...word, password: U.password });
      check("P5b.13 fail-closed: DB error on try → 503, on use → refused; Auth refusing the code or the password → refused",
        dbDown.status === 503 && !dbDown.reached && useDown.status === 403 && useDown.error === "code_used" && !useDown.reached
          && authDownCode.status === 403 && authDownCode.error === "code_invalid" && !authDownCode.reached
          && authDownPw.status === 403 && authDownPw.error === "wrong_password" && !authDownPw.reached,
        { db_try: dbDown, db_use: useDown, auth_code: authDownCode, auth_password: authDownPw });

      // 14. the API roles: anon and a signed-in user reach neither the functions nor the table through the REST gateway
      const rowsBefore = Number((await db.query("SELECT count(*) n FROM public.account_deletion_challenges")).rows[0].n);
      const rest = {};
      for (const [who, bearer] of [["anon", T.anonKey], ["authenticated", token]]) {
        for (const fn of ["account_deletion_challenge_issue", "account_deletion_challenge_try", "account_deletion_challenge_use"]) {
          const res = await fetch(`${T.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: T.anonKey, authorization: `Bearer ${bearer}`, "content-type": "application/json" },
            body: JSON.stringify(fn.endsWith("use") ? { p_user: U.id, p_challenge: idU } : { p_user: U.id }) });
          rest[`${who} rpc/${fn}`] = res.status;
        }
        const tbl = await fetch(`${T.url}/rest/v1/account_deletion_challenges?select=*`, { headers: { apikey: T.anonKey, authorization: `Bearer ${bearer}` } });
        rest[`${who} table`] = tbl.status;
      }
      const rowsAfter = Number((await db.query("SELECT count(*) n FROM public.account_deletion_challenges")).rows[0].n);
      check("P5b.14 anon and authenticated: every function and the table refused through REST; nothing written",
        Object.values(rest).every((s) => s === 401 || s === 403 || s === 404) && rowsAfter === rowsBefore, { rest });
    }

    // the two test accounts own nothing: removed by this step (only them); their challenges go with them
    for (const u of [U, V]) {
      const del = await admin.deleteUser(u.id);
      check(`the step's own test account ${u.role} removed`, !del.error, { error: errInfo(del.error) });
    }
    if (has0024) {
      const left = Number((await db.query("SELECT count(*) n FROM public.account_deletion_challenges WHERE user_id = ANY($1::uuid[])", [[U.id, V.id]])).rows[0].n);
      check("their challenges went with the accounts", left === 0, { left });
    }
    await db.end();
    finish();
  },

  async delete() {
    const db = await connect();
    await requireMarker(db);
    const A = await newUser(db, "del");
    const B = await newUser(db, "keep");
    const sa = await signIn(A);
    const sb = await signIn(B);
    const na = await uploadMany(sa.client, A, 30);
    await uploadMany(sb.client, B, 5);
    // a person's own rows through the API (as the app writes them)
    const ja = await sa.client.from("journal_notes").insert({ user_id: A.id, id: "n1", data: { id: "n1", body: "pilot", createdAt: new Date().toISOString() } });
    const jb = await sb.client.from("journal_notes").insert({ user_id: B.id, id: "n1", data: { id: "n1", body: "pilot", createdAt: new Date().toISOString() } });
    check("test data: 30 files of the account to delete", na === 30, { uploaded: na });
    check("test data: a journal row of each account (through the API, as the app writes it)", !ja.error && !jb.error, { errors: [errInfo(ja.error), errInfo(jb.error)] });
    const before = await snapshot(db, B);
    const stats0 = (await db.query("SELECT metric, sum(n)::int n FROM public.account_deletion_stats GROUP BY metric")).rows;
    const calls = await deleteThroughRoute(A);
    note("route calls", { calls });
    check("the route answered «deleted» (200, state: deleted)", calls.at(-1)?.deleted === true, { last: calls.at(-1) });
    const l = await leftovers(db, A.id, A.email);
    note("leftovers of the deleted account", l);
    check("no Auth user, identity, session or refresh token; no AYRA row; no file", isGone(l));
    check("the other account is unchanged", (await snapshot(db, B)) === before);
    const statsCols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'account_deletion_stats' ORDER BY 1")).rows.map((r) => r.column_name);
    check("the technical record holds only day, metric and a number", JSON.stringify(statsCols) === JSON.stringify(["day", "metric", "n"]), { columns: statsCols });
    note("counters before / after", { before: stats0, after: (await db.query("SELECT metric, sum(n)::int n FROM public.account_deletion_stats GROUP BY metric")).rows });
    await db.end();
    finish();
  },

  async resume() {
    const { handleAccountDeletion } = await import("../../lib/account-deletion/handler.ts");
    const { createRateLimiter } = await import("../../lib/game-server/rate-limit.ts");
    const db = await connect();
    await requireMarker(db);
    const A = await newUser(db, "resume");
    const s = await signIn(A);
    await uploadMany(s.client, A, 40);
    const svc = service();
    let calls = 0;
    // the app's own handler with the real database and Storage — except that the first removal removes only half and fails
    const res = await handleAccountDeletion(new Request("http://pilot/api/account/delete", { method: "POST", body: JSON.stringify({ confirm: "DELETE", password: A.password }) }), {
      enabled: true,
      getUser: async () => ({ id: A.id, email: A.email }),
      verifyPassword: async (email, password) => !(await anon().auth.signInWithPassword({ email, password })).error,
      sendCode: async () => ({ error: "failed" }),
      verifyCode: async () => null,
      rpc: async (fn, args) => {
        const { data, error } = await svc.rpc(fn, args);
        return { data, error: error ? { code: error.code, message: error.message } : null };
      },
      removeFiles: async (bucket, names) => {
        calls += 1;
        if (calls === 1) {
          const half = names.slice(0, Math.ceil(names.length / 2));
          const { data } = await svc.storage.from(bucket).remove(half);
          return { removed: (data || []).map((o) => o.name), error: "storage_error" };
        }
        const { data, error } = await svc.storage.from(bucket).remove(names);
        return { removed: (data || []).map((o) => o.name), error: error ? "storage_error" : null };
      },
      signOutOthers: async () => ({ error: null }),
      deleteAuthUser: async () => ({ error: "not in this half" }),
      limiter: createRateLimiter({ limit: 100, windowMs: 60_000 }),
      now: () => Date.now(),
    });
    const leftHalf = await filesOf(db, A.id);
    check("a failure half-way answers «retry» and keeps the request", isRetryResponse(res.status, res.body) && !isDeletedResponse(res.status, res.body), { status: res.status, body: res.body });
    check("about half of the files are still there; the account too", leftHalf > 0 && leftHalf < 40 && (await leftovers(db, A.id, A.email)).auth_users === 1, { files_left: leftHalf });
    const st = (await db.query("SELECT state, attempts, last_error FROM public.account_deletions WHERE user_id = $1", [A.id])).rows[0];
    note("the request after the failure", st || {});
    const cont = await deleteThroughRoute(A);
    note("continued through the route", { calls: cont });
    const l = await leftovers(db, A.id, A.email);
    check("continued through the route: deleted, nothing left", cont.at(-1)?.deleted === true && isGone(l), l);
    await db.end();
    finish();
  },

  async volume() {
    const n = Number(opt("--files", "3000"));
    const db = await connect();
    await requireMarker(db);
    const A = await newUser(db, "volume");
    const s = await signIn(A);
    const t0 = Date.now();
    const up = await uploadMany(s.client, A, n);
    note("uploaded", { files: up, ms: Date.now() - t0 });
    // the volume is the one asked for: fewer uploads (Storage refused some) would make the timing below meaningless
    // (the account is still deleted below, so nothing is left behind)
    check(`uploaded exactly --files ${n} (the volume measured is the one asked for)`, up === n, { uploaded: up, requested: n });
    const calls = await deleteThroughRoute(A, { maxCalls: 20 });
    const total = calls.reduce((x, c) => x + c.ms, 0);
    note("route calls", { calls, total_ms: total });
    const l = await leftovers(db, A.id, A.email);
    check(`${up} files deleted, nothing left`, calls.at(-1)?.deleted === true && isGone(l), l);
    check("no single call came near the Vercel limit (Hobby 300 s; alarm at 240 s)", calls.every((c) => c.ms < 240_000), { longest_ms: Math.max(...calls.map((c) => c.ms)) });
    await db.end();
    finish();
  },

  async leftovers() {
    const id = opt("--user");
    if (!/^[0-9a-f-]{36}$/i.test(id || "")) {
      console.error("REFUSED --user <uuid> is required");
      process.exit(2);
    }
    const db = await connect({ readOnly: true });
    await requireMarker(db);
    const l = await leftovers(db, id, opt("--email"));
    await db.end();
    note("leftovers", l);
    check("nothing of the account is left in Auth, AYRA tables or Storage", isGone(l));
    finish();
  },

  async cleanup() {
    const db = await connect();
    await requireMarker(db);
    // the WHOLE list first (every row of auth.users, soft-deleted ones included); one account that is not a pilot test
    // account created by this tool — and nothing at all is deleted
    const users = (await db.query("SELECT id::text AS id, email FROM auth.users")).rows;
    const plan = planCleanup(users, readRegistry());
    if (!plan.ok) {
      check("every account in the project is a pilot test account created by this tool — nothing deleted", false, { foreign_accounts: plan.foreign.length });
      await db.end();
      return finish();
    }
    check("every account in the project is a pilot test account created by this tool", true, { accounts: plan.targets.length });
    const svc = service();
    for (const u of users) {
      // only this account's own files (its folder or its uploads); its rows go with the auth user (foreign keys)
      for (;;) {
        const names = (await db.query("SELECT name FROM storage.objects WHERE bucket_id = $1 AND (owner_id = $2 OR (storage.foldername(name))[1] = $2) LIMIT 1000", [BUCKET, u.id])).rows.map((r) => r.name);
        if (!names.length) break;
        const { error } = await svc.storage.from(BUCKET).remove(names);
        if (error) break;
      }
      const del = await svc.auth.admin.deleteUser(u.id);
      check(`removed test account ${u.id.slice(0, 8)}`, !del.error, { error: errInfo(del.error) });
    }
    await db.end();
    finish();
  },

  async rollback() {
    // --to was checked by the guard (required, a migration of this repo); the whole plan is checked before any .down runs
    const { to } = parseRollbackTo(argv, migrationFiles(MIGRATIONS_DIR));
    const db = await connect();
    await requireMarker(db);
    const r = await runRollback({
      query: (sql, args) => db.query(sql, args),
      to,
      files: migrationFiles(MIGRATIONS_DIR),
      hasDown: (f) => existsSync(path.join(MIGRATIONS_DIR, f)),
      readDown: (f) => readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"),
    });
    note("rollback plan", { to, plan: r.plan });
    if (!r.ok && !r.failed) check("the rollback plan is complete (nothing ran)", false, { reason: r.reason });
    for (const f of r.done) check(`rolled back ${f}`, true);
    if (r.failed) check(`rolled back ${r.failed.name}`, false, { error: { code: r.failed.code, message: r.failed.message } });
    await db.end();
    finish();
  },

  async "forget-secrets"() {
    // local only (nothing in the pilot project changes): overwrites and removes the throwaway passwords and the pilot build
    const removed = forgetSecrets();
    check("the pilot's local secrets are removed", true, { files: removed.length });
    finish();
  },

  async serve() {
    // Next loads .env* files by itself: none may be in this folder (the pilot's own .env.pilot.local is never read by Next)
    const loaded = nextEnvFiles(readdirSync("."));
    if (loaded.length) {
      console.error(`REFUSED ${loaded.join(", ")} in this folder: Next would load it into the pilot app (use a clean worktree)`);
      process.exit(2);
    }
    const port = opt("--port", "3200");
    if (!/^[0-9]{4,5}$/.test(port)) {
      console.error("REFUSED --port must be a number");
      process.exit(2);
    }
    // the app's whole environment: system variables from an allowlist and the pilot's own — nothing else of this shell
    const appEnv = buildServeEnv(process.env, T);
    const problems = serveEnvProblems(appEnv, T, env.AYRA_PRODUCTION_PROJECT_REF);
    if (problems.length) {
      for (const pr of problems) console.error(`REFUSED ${redact(pr, secrets)}`);
      process.exit(2);
    }
    const runCmd = (args) => new Promise((res, rej) => {
      const p = spawn(process.platform === "win32" ? "npx.cmd" : "npx", args, { env: appEnv, stdio: "inherit", shell: process.platform === "win32" });
      p.on("exit", (c) => (c === 0 ? res() : rej(new Error(`${args.join(" ")} exited ${c}`))));
    });
    await runCmd(["next", "build"]);
    console.log(`pilot app on http://localhost:${port} (deletion flag on in this process only; Ctrl+C stops it)`);
    await runCmd(["next", "start", "-p", port]);
  },
};

steps[step]().catch((e) => {
  // an error text can quote what failed: redacted like every other output
  const message = redact(String(e?.message ?? e), secrets).slice(0, 300);
  console.error(`ERROR ${message}`);
  try {
    results.push({ name: "error", pass: false, message });
    writeFileSync(path.join(outDir, `${step}.json`), redact(JSON.stringify({ step, run, results, notices }, null, 2), secrets));
  } catch {
    // nothing more to save
  }
  process.exit(1);
});
