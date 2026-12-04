"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { DELETED_ACCOUNTS_EVENT, AppStorage } from "@/lib/storage";
// the light erase (no Market Focus logic, no Temporal): it is part of every page, never fetched at the moment of erasing
import { deleteAccountDeviceData, deletedAccountsWithDeviceCopy } from "@/lib/storage/account-erase";
import { fenceUnavailable } from "@/lib/storage/space-fence";

/**
 * Q4.7-Б1 — on a device of an account that was deleted elsewhere: its copy is still kept here (the journal, the game,
 * screenshots). The person decides to erase it; nothing is written into it again meanwhile (lib/storage).
 */
export function DeletedAccountNotice() {
  const { dict } = useApp();
  const t = dict.account.deletion;
  const { authState } = useAuth();
  const [ids, setIds] = useState<string[]>([]);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<false | "partial" | "storage">(false);

  useEffect(() => {
    // on every change of who is signed in, and whenever an account is marked deleted — here or in another tab; the mark
    // can come after the sign-out it causes has already been shown (supabase-js may sign out first on a failed refresh)
    // a copy counts while its keys or its browser databases keep anything (an older or partial erase may have removed the
    // keys first); only the latest reading is applied
    let latest = 0;
    const visible = (id: string) => AppStorage.getActiveSpaceId() !== `account:${id}`;
    const read = () => {
      const mine = ++latest;
      void deletedAccountsWithDeviceCopy()
        .catch(() => AppStorage.deletedAccountsWithLocalData())
        .then((found) => { if (mine === latest) setIds(found.filter(visible)); });
    };
    read();
    const onStorage = (e: StorageEvent) => { if (e.key === "ayra_deleted_accounts") read(); };
    window.addEventListener(DELETED_ACCOUNTS_EVENT, read);
    window.addEventListener("storage", onStorage);
    return () => {
      latest = -1;
      window.removeEventListener(DELETED_ACCOUNTS_EVENT, read);
      window.removeEventListener("storage", onStorage);
    };
  }, [authState]);

  if (hidden || ids.length === 0) return null;
  const erase = async () => {
    setBusy(true);
    setFailed(false);
    let failure: "none" | "partial" | "storage" = "none";
    // a copy whose erase failed keeps its keys, so the notice stays and offers the erase again (never a partial "done"); an
    // erase refused because the browser's database cannot be checked changed nothing, and says so
    for (const id of ids) {
      await deleteAccountDeviceData(id).catch((e) => {
        if (failure !== "partial") failure = fenceUnavailable(e) ? "storage" : "partial";
      });
    }
    setBusy(false);
    setFailed(failure === "none" ? false : failure);
    // this and any other notice of this tab (the page may have changed meanwhile) read again what is really left
    window.dispatchEvent(new CustomEvent(DELETED_ACCOUNTS_EVENT));
  };
  return (
    <div role="status" className="mx-4 mt-3 flex flex-col gap-2 rounded-xl border border-vi/40 bg-pri/20 p-3 text-xs text-tx sm:flex-row sm:items-center sm:justify-between"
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
  );
}
