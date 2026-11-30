import type { Page } from "@playwright/test";
import { emptyRiskBundle } from "../../lib/journal/risk/types";
import { assignRisk, saveRiskSystem } from "../../lib/journal/risk/model";
import { saveRiskDay } from "../../lib/journal/risk/daily";

/** Synthetic retired Builder data; the simplified Journal must never open/write it. */
export async function seedRiskArchive(page: Page, space = "guest") {
  let bundle = saveRiskSystem(emptyRiskBundle(), null, "Retained system", "", [{
    id: "risk", kind: "tradeRisk", category: "capital", name: "", description: "", enabled: true,
    mode: "automatic", reaction: "confirm", value: .25, unit: "percent",
  }], false, "2026-11-28T08:00:00Z", () => crypto.randomUUID());
  bundle = assignRisk(bundle, "usd", bundle.systems[0].versions[0].id, "2026-11-28T08:00:00Z", "2026-11-28T08:00:00Z", () => crypto.randomUUID());
  bundle = saveRiskDay(bundle, { accountId: "usd", date: "2026-11-29", timezone: "UTC", currency: "USD", assignmentId: bundle.assignments[0].id, versionId: bundle.assignments[0].versionId!, overrides: { risk: { value: .1, unit: "percent" } } }, "2026-11-29T08:00:00Z", () => crypto.randomUUID());
  const row = { space, bundle, remoteRevision: 1, pending: [], conflict: null, backups: [] };
  await page.evaluate(async row => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ayra-journal-risk-v1", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("spaces", { keyPath: "space" });
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("spaces", "readwrite"); tx.objectStore("spaces").put(row);
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error);
    }); db.close();
  }, row);
  return row;
}

export async function readRiskArchive(page: Page, space = "guest") {
  return page.evaluate(async space => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ayra-journal-risk-v1", 1);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    return new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction("spaces", "readonly"), request = tx.objectStore("spaces").get(space);
      request.onsuccess = () => { db.close(); resolve(request.result); }; request.onerror = () => reject(request.error);
    });
  }, space);
}
