"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui";
import { useAuth } from "@/lib/auth/auth-context";
import { useApp } from "@/lib/context";
import { billingFeatures } from "@/lib/billing/features";
import { catalogKinds, featuresForKind, validateCatalog, type CatalogEntry, type CatalogKind } from "@/lib/universe/catalog.mjs";

const field = "w-full min-h-[44px] rounded-lg border border-line bg-ink/60 px-3 py-2 text-sm text-tx focus-visible:ring-2 focus-visible:ring-vi";
const button = "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-line px-3 text-sm font-medium text-tx hover:border-vi disabled:opacity-50";
const slots = ["head", "top", "outer", "bottom", "shoes", "cloak", "gloves", "accessory", "aura", "companion"];
type Row = { entry: CatalogEntry; currentRevision: number | null; currentActive: boolean | null };
type Editor = { kind: CatalogKind; name: string; revision: string; feature: string; ru: string; en: string; mode: "palette" | "asset"; top: string; bottom: string; shoes: string; accent: string; asset: string; slot: string; verification: string; rewardPolicy: string; questIds: string };
const initial: Editor = { kind: "skin", name: "", revision: "1", feature: "proCosmetics", ru: "", en: "", mode: "palette", top: "#50348f", bottom: "#302448", shoes: "#b8a4e6", accent: "#a38ad1", asset: "", slot: "head", verification: "", rewardPolicy: "", questIds: "" };

function toEntry(editor: Editor): CatalogEntry {
  const { kind, name, revision, feature, ru, en } = editor;
  let definition: object;
  if (kind === "skin" && editor.mode === "palette") definition = { type: "palette", top: editor.top, bottom: editor.bottom, shoes: editor.shoes, accent: editor.accent };
  else if (kind === "quest") definition = { verification: editor.verification, rewardPolicy: editor.rewardPolicy };
  else if (kind === "campaign" || kind === "event") definition = { questIds: editor.questIds.split(/[\n,]/).map(value => value.trim()).filter(Boolean) };
  else if (kind === "equipment") definition = { asset: editor.asset, slot: editor.slot };
  else definition = { asset: editor.asset };
  return validateCatalog({ schemaVersion: 1, entries: [{ id: `${kind}.${name.trim()}`, revision: Number(revision), kind, feature, names: { ru: ru.trim(), en: en.trim() }, definition }] })[0];
}

function CatalogEditor({ save, busy, edit }: { save: (manifest: object) => Promise<boolean>; busy: boolean; edit: CatalogEntry | null }) {
  const { dict } = useApp(); const t = dict.universeAdmin;
  const [editor, setEditor] = useState<Editor>(initial);
  const [invalid, setInvalid] = useState(false);
  const [batch, setBatch] = useState<CatalogEntry[] | null>(null);
  const fileRequest = useRef(0);
  const update = <K extends keyof Editor>(key: K, value: Editor[K]) => setEditor(previous => ({ ...previous, [key]: value }));
  useEffect(() => {
    if (!edit) return;
    const d = edit.definition;
    setEditor({ ...initial, kind: edit.kind, name: edit.id.split(".")[1], revision: String(edit.revision + 1), feature: edit.feature, ru: edit.names.ru, en: edit.names.en,
      mode: d.type === "palette" ? "palette" : "asset", top: String(d.top ?? initial.top), bottom: String(d.bottom ?? initial.bottom), shoes: String(d.shoes ?? initial.shoes), accent: String(d.accent ?? initial.accent), asset: String(d.asset ?? ""), slot: String(d.slot ?? "head"), verification: String(d.verification ?? ""), rewardPolicy: String(d.rewardPolicy ?? ""), questIds: Array.isArray(d.questIds) ? d.questIds.join("\n") : "" });
    setInvalid(false);
  }, [edit]);
  const asset = editor.kind !== "quest" && editor.kind !== "campaign" && editor.kind !== "event" && (editor.kind !== "skin" || editor.mode === "asset");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setInvalid(false);
    let entry; try { entry = toEntry(editor); } catch { setInvalid(true); return; }
    if (await save({ schemaVersion: 1, entries: [entry] })) setEditor(initial);
  }
  async function chooseFile(file: File | undefined) {
    const sequence = ++fileRequest.current; setBatch(null); setInvalid(false);
    if (!file) return;
    if (file.size > 2_000_000) { setInvalid(true); return; }
    try { const entries = validateCatalog(JSON.parse(await file.text())); if (sequence === fileRequest.current) setBatch(entries); }
    catch { if (sequence === fileRequest.current) setInvalid(true); }
  }
  return <section className="card space-y-3 min-w-0" aria-labelledby="catalog-editor-title">
    <h2 id="catalog-editor-title" className="font-semibold text-tx">{t.newEntry}</h2>
    <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-xs text-mu">{t.kind}<select className={field} value={editor.kind} onChange={event => { const kind = event.target.value as CatalogKind; setEditor(previous => ({ ...initial, kind, feature: featuresForKind(kind)[0], ru: previous.ru, en: previous.en })); }}>{catalogKinds.map(kind => <option value={kind} key={kind}>{t.kinds[kind]}</option>)}</select></label>
      <label className="space-y-1 text-xs text-mu">{t.access}<select className={field} value={editor.feature} onChange={event => update("feature", event.target.value)}>{featuresForKind(editor.kind).map(feature => <option key={feature} value={feature}>{billingFeatures[feature].minimumPlan} · {t.features[feature as keyof typeof t.features] ?? feature}</option>)}</select></label>
      <label className="space-y-1 text-xs text-mu">{t.id}<input required className={field} value={editor.name} onChange={event => update("name", event.target.value)} pattern="[a-z][a-z0-9_]{0,79}" placeholder="new_item" /></label>
      <label className="space-y-1 text-xs text-mu">{t.revision}<input required className={field} type="number" min="1" max="2147483647" value={editor.revision} onChange={event => update("revision", event.target.value)} /></label>
      <label className="space-y-1 text-xs text-mu">{t.nameRu}<input required className={field} maxLength={120} value={editor.ru} onChange={event => update("ru", event.target.value)} /></label>
      <label className="space-y-1 text-xs text-mu">{t.nameEn}<input required className={field} maxLength={120} value={editor.en} onChange={event => update("en", event.target.value)} /></label>
      {editor.kind === "skin" && <label className="space-y-1 text-xs text-mu">{t.format}<select className={field} value={editor.mode} onChange={event => update("mode", event.target.value as Editor["mode"])}><option value="palette">{t.palette}</option><option value="asset">{t.asset}</option></select></label>}
      {editor.kind === "skin" && editor.mode === "palette" && <div className="grid grid-cols-4 gap-2 sm:col-span-2">{(["top","bottom","shoes","accent"] as const).map(key => <label className="space-y-1 text-xs text-mu" key={key}>{t.colors[key]}<input className="h-11 w-full rounded border border-line bg-ink" type="color" value={editor[key]} onChange={event => update(key, event.target.value)} /></label>)}</div>}
      {asset && <label className="space-y-1 text-xs text-mu sm:col-span-2">{t.asset}<input required className={field} value={editor.asset} onChange={event => update("asset", event.target.value)} placeholder="universe/collection/item.glb" /></label>}
      {editor.kind === "equipment" && <label className="space-y-1 text-xs text-mu">{t.slot}<select className={field} value={editor.slot} onChange={event => update("slot", event.target.value)}>{slots.map(slot => <option key={slot} value={slot}>{dict.slots[slot as keyof typeof dict.slots] ?? slot}</option>)}</select></label>}
      {editor.kind === "quest" && <><label className="space-y-1 text-xs text-mu">{t.verification}<input required className={field} value={editor.verification} onChange={event => update("verification", event.target.value)} /></label><label className="space-y-1 text-xs text-mu">{t.rewardPolicy}<input required className={field} value={editor.rewardPolicy} onChange={event => update("rewardPolicy", event.target.value)} /></label></>}
      {(editor.kind === "campaign" || editor.kind === "event") && <label className="space-y-1 text-xs text-mu sm:col-span-2">{t.questIds}<textarea required className={field} rows={3} value={editor.questIds} onChange={event => update("questIds", event.target.value)} placeholder="quest.first" /></label>}
      <button type="submit" className={`${button} bg-pri sm:col-span-2`} disabled={busy}>{t.saveDraft}</button>
    </form>
    <div className="space-y-2 border-t border-line pt-3">
      <label className="block space-y-1 text-xs text-mu">{t.importFile}<input type="file" accept=".json,application/json" className={field} onChange={event => void chooseFile(event.target.files?.[0])} /></label>
      {batch && <button className={button} disabled={busy} onClick={async () => { if (await save({ schemaVersion: 1, entries: batch })) setBatch(null); }}>{t.importDrafts} ({batch.length})</button>}
    </div>
    {invalid && <p className="text-sm text-mu" role="alert">{t.invalid_catalog}</p>}
  </section>;
}

export default function UniverseAdminPage() {
  const { user, authState, isSpaceReady } = useAuth(); const { dict, lang } = useApp(); const t = dict.universeAdmin;
  const owner = authState === "authenticated" && isSpaceReady && !!user?.isOwner;
  const ownerId = owner ? user?.id : undefined;
  const [rows, setRows] = useState<Row[]>([]); const [hasMore, setHasMore] = useState(false); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState("");
  const [edit, setEdit] = useState<CatalogEntry | null>(null); const [confirm, setConfirm] = useState<{ row: Row; action: "publish" | "retire" } | null>(null);
  const [loaded, setLoaded] = useState(false); const generation = useRef(0); const mutation = useRef<symbol | null>(null);
  const load = useCallback(async (after?: CatalogEntry) => {
    if (!ownerId) return;
    const request = ++generation.current;
    const suffix = after ? `?afterId=${encodeURIComponent(after.id)}&afterRevision=${after.revision}` : "";
    try {
      const response = await fetch(`/api/admin/universe${suffix}`, { cache: "no-store" }); const data = await response.json();
      if (request !== generation.current) return;
      if (!response.ok) throw Error(data.error ?? "unavailable");
      setRows(previous => after ? [...previous, ...data.rows] : data.rows); setHasMore(data.hasMore); setLoaded(true);
    } catch (error) { if (request === generation.current) { setRows([]); setHasMore(false); setLoaded(false); setNotice(error instanceof Error ? error.message : "unavailable"); } }
  }, [ownerId]);
  const invalidate = useCallback(() => { ++generation.current; }, []);
  useEffect(() => { setRows([]); setLoaded(false); setNotice(""); setConfirm(null); setEdit(null); setBusy(false); mutation.current = null; void load(); return invalidate; }, [load, invalidate]);
  async function mutate(body: object): Promise<boolean> {
    if (!ownerId || mutation.current) return false;
    const token = Symbol(); mutation.current = token; setBusy(true); setNotice(""); const request = generation.current;
    try {
      const response = await fetch("/api/admin/universe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const data = await response.json();
      if (request !== generation.current) return false;
      if (!response.ok) throw Error(data.error ?? "unavailable");
      setNotice("saved"); setConfirm(null); await load(); return true;
    } catch (error) { if (request === generation.current) setNotice(error instanceof Error ? error.message : "unavailable"); return false; }
    finally { if (mutation.current === token) { mutation.current = null; setBusy(false); } }
  }
  if (!owner) return <div className="card mx-auto max-w-xl"><h1 className="text-lg font-semibold">{t.title}</h1><p className="text-sm text-mu">{authState === "loading" ? t.loading : t.forbidden}</p></div>;
  const message = notice === "saved" ? t.saved : (t as unknown as Record<string, unknown>)[notice];
  return <div className="mx-auto max-w-6xl space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold text-tx">{t.title}</h1><Link href="/settings" className={button}>{dict.nav.settings}</Link></header>
    {notice && <p role="status" className="rounded-lg border border-line p-3 text-sm">{typeof message === "string" ? message : t.unavailable}</p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      {loaded ? <CatalogEditor key={ownerId} save={manifest => mutate({ action: "import", manifest })} busy={busy} edit={edit} /> : <div className="card text-sm text-mu">{notice ? t.unavailable : t.loading}</div>}
      <section className="card space-y-3 min-w-0"><div className="flex items-center justify-between"><h2 className="font-semibold">{t.catalog}</h2><button className={button} disabled={busy} onClick={() => void load()}>{t.refresh}</button></div>
        {loaded && !rows.length && <p className="text-sm text-mu">{t.empty}</p>}
        <ul className="space-y-2">{rows.map(row => { const entry = row.entry; const active = row.currentActive && row.currentRevision === entry.revision; return <li key={`${entry.id}@${entry.revision}`} className="rounded-lg border border-line p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-sm text-tx break-all">{entry.names[lang]}</span><span className="text-xs text-mu">{active ? t.published : row.currentRevision === entry.revision ? t.retired : row.currentRevision === null ? t.draft : t.inactive}</span></div>
          <p className="text-xs text-mu break-all">{entry.id} · {t.revision} {entry.revision} · {billingFeatures[entry.feature].minimumPlan}</p>
          <div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={() => setEdit(entry)}>{t.newRevision}</button><button className={button} disabled={busy} onClick={() => setConfirm({ row, action: active ? "retire" : "publish" })}>{active ? t.retire : t.publish}</button></div>
        </li>; })}</ul>
        {hasMore && <button className={button} disabled={busy || !loaded} onClick={() => void load(rows[rows.length - 1]?.entry)}>{t.more}</button>}
      </section>
    </div>
    <Modal isOpen={!!confirm} onClose={() => { if (!busy) setConfirm(null); }} title={t.confirmTitle} closeLabel={t.cancel}>
      {confirm && <div className="space-y-3"><p className="text-sm">{confirm.action === "publish" ? t.confirmPublish : t.confirmRetire} · {confirm.row.entry.names[lang]} · {t.revision} {confirm.row.entry.revision}</p><div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={() => setConfirm(null)}>{t.cancel}</button><button className={`${button} bg-pri`} disabled={busy} onClick={() => void mutate({ action: confirm.action, id: confirm.row.entry.id, revision: confirm.row.entry.revision, expectedRevision: confirm.row.currentRevision, expectedActive: confirm.row.currentActive })}>{t.confirm}</button></div></div>}
    </Modal>
  </div>;
}
