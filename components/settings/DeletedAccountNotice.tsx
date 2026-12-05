"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { DELETED_ACCOUNTS_EVENT, AppStorage } from "@/lib/storage";
import { ACCOUNT_DELETED_PREFIX, ACCOUNT_DELETION_PREFIX } from "@/lib/storage/device-keys";
// the light erase (no Market Focus logic, no Temporal): it is part of every page, never fetched at the moment of erasing
import { deleteAccountDeviceData, deletionsOnDevice, eraseUnconfirmedCopy, localProfile } from "@/lib/storage/account-erase";
import { fenceUnavailable, subscribeFence } from "@/lib/storage/space-fence";

type Failure = false | "partial" | "storage";

/**
 * Q4.7-Б1 / AC-4a — on this device, a copy of an account that is not signed in here:
 * - deleted on the server (this device holds the confirmation): the person may erase the copy; nothing is written into it
 *   again meanwhile (lib/storage);
 * - its deletion was asked from this device but the server's answer is unknown (A2): the person may erase this device's
 *   copy after seeing which profile it is and confirming; the account on the server is not touched.
 */
/** `onAuthScreen`: below the auth screens' fixed language switch (top right), which would cover the notice's corner. */
export function DeletedAccountNotice({ onAuthScreen = false }: { onAuthScreen?: boolean }) {
  const { dict } = useApp();
  const t = dict.account.deletion;
  const { authState } = useAuth();
  const [ids, setIds] = useState<string[]>([]);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Failure>(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [unknownFailed, setUnknownFailed] = useState<Failure>(false);

  useEffect(() => {
    // on every change of who is signed in, and whenever a deletion record changes — here or in another tab (localStorage
    // keys, the fence's marks); a copy counts while its keys or its browser databases keep anything; only the latest
    // reading is applied
    let latest = 0;
    const visible = (id: string) => AppStorage.getActiveSpaceId() !== `account:${id}`;
    const read = () => {
      const mine = ++latest;
      void deletionsOnDevice()
        .catch(() => ({ deleted: AppStorage.deletedAccountsWithLocalData(), unknown: [] as string[] }))
        .then((found) => {
          if (mine !== latest) return;
          setIds(found.deleted.filter(visible));
          setUnknown(found.unknown.filter(visible));
        });
    };
    read();
    const onStorage = (e: StorageEvent) => {
      const k = e.key;
      if (k === null || k === "ayra_deleted_accounts" || k.startsWith(ACCOUNT_DELETED_PREFIX) || k.startsWith(ACCOUNT_DELETION_PREFIX)) read();
    };
    window.addEventListener(DELETED_ACCOUNTS_EVENT, read);
    window.addEventListener("storage", onStorage);
    const unsubscribe = subscribeFence(read);
    return () => {
      latest = -1;
      window.removeEventListener(DELETED_ACCOUNTS_EVENT, read);
      window.removeEventListener("storage", onStorage);
      unsubscribe();
    };
  }, [authState]);

  if (hidden || (ids.length === 0 && unknown.length === 0)) return null;
  const failureOf = (e: unknown): Failure => (fenceUnavailable(e) ? "storage" : "partial");
  const reread = () => window.dispatchEvent(new CustomEvent(DELETED_ACCOUNTS_EVENT));
  const erase = async () => {
    setBusy(true);
    setFailed(false);
    let failure: Failure = false;
    // a copy whose erase failed keeps its keys, so the notice stays and offers the erase again (never a partial "done"); an
    // erase refused because the browser's database cannot be checked changed nothing, and says so
    for (const id of ids) {
      await deleteAccountDeviceData(id).catch((e) => {
        if (failure !== "partial") failure = failureOf(e);
      });
    }
    setBusy(false);
    setFailed(failure);
    // this and any other notice of this tab (the page may have changed meanwhile) read again what is really left
    reread();
  };
  const eraseUnknown = async (id: string) => {
    setBusy(true);
    setUnknownFailed(false);
    let failure: Failure = false;
    await eraseUnconfirmedCopy(id).catch((e) => (failure = failureOf(e)));
    setBusy(false);
    setUnknownFailed(failure);
    if (!failure) setConfirming(null);
    reread();
  };
  const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
  return (
    <div className={`mx-4 space-y-2 ${onAuthScreen ? "mt-16" : "mt-3"}`}>
      {ids.length > 0 && (
        <div role="status" className="flex flex-col gap-2 rounded-xl border border-vi/40 bg-pri/20 p-3 text-xs text-tx sm:flex-row sm:items-center sm:justify-between"
          data-testid="deleted-account-notice">
          <div>
            <p>{t.otherDevice}</p>
            {failed && <p role="alert" className="mt-1 text-red-300" data-testid="deleted-account-erase-failed">{failed === "storage" ? t.eraseStorageUnavailable : t.eraseFailed}</p>}
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={erase} disabled={busy} className="btn-danger px-3 py-1.5 text-xs" data-testid="deleted-account-erase">{t.eraseCopy}</button>
            <button type="button" onClick={() => setHidden(true)} disabled={busy} className="btn-ghost border border-line px-3 py-1.5 text-xs">{t.keepCopy}</button>
          </div>
        </div>
      )}
      {unknown.map((id) => {
        const p = localProfile(id);
        const profile = fill(p.name ? t.unknownProfile : t.unknownProfileNoName, { name: p.name ?? "", trades: p.trades, id: id.slice(0, 8) });
        const open = confirming === id;
        return (
          <div key={id} role="status" className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-tx" data-testid="unknown-deletion-notice" data-account={id}>
            <p className="font-semibold">{t.unknownTitle}</p>
            <p>{t.unknownLead}</p>
            <p className="font-semibold" data-testid="unknown-deletion-profile">{profile}</p>
            {!open ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setConfirming(id); setUnknownFailed(false); }} disabled={busy} className="btn-danger px-3 py-1.5 text-xs"
                  data-testid="unknown-deletion-erase">{t.eraseLocal}</button>
                <button type="button" onClick={() => setHidden(true)} disabled={busy} className="btn-ghost border border-line px-3 py-1.5 text-xs">{t.keepCopy}</button>
              </div>
            ) : (
              <div className="space-y-2 rounded-lg border border-red-500/40 bg-red-500/10 p-2" data-testid="unknown-deletion-confirm">
                <p className="text-red-300">{t.eraseLocalWarning}</p>
                {unknownFailed && <p role="alert" className="text-red-300" data-testid="unknown-deletion-failed">{unknownFailed === "storage" ? t.eraseStorageUnavailable : t.eraseFailed}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void eraseUnknown(id)} disabled={busy} className="btn-danger px-3 py-1.5 text-xs"
                    data-testid="unknown-deletion-confirm-erase">{t.eraseLocalConfirm}</button>
                  <button type="button" onClick={() => setConfirming(null)} disabled={busy} className="btn-ghost border border-line px-3 py-1.5 text-xs"
                    data-testid="unknown-deletion-cancel">{t.cancel}</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
