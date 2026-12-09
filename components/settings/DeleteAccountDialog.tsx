"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, KeyRound } from "lucide-react";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { useAuthCapabilities } from "@/lib/auth/use-auth-capabilities";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { AppStorage } from "@/lib/storage";
import { eraseAfterServerDeletion } from "@/lib/storage/account-erase";
import { setLocalEraseRunning } from "@/lib/auth/local-erase";
import { classifyDeletionResponse, confirmServerDeletion, confirmationKept, type DeletionAnswer } from "@/lib/storage/account-deletion";
import { deletionProof, type DeletionProofMode } from "@/lib/account-deletion/proof";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Button, Modal } from "@/components/ui";
import { PasswordInput } from "@/components/ui/forms";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  resuming?: boolean;
  /** F2-B: no password and no auth letters — the settings close this and open «Create a password», then come back */
  onNeedPassword?: () => void;
};
type ErrorKey = keyof ReturnType<typeof useApp>["dict"]["account"]["deletion"]["errors"];

/**
 * Q4.7-Б1 — «Delete account» (docs/q4-7-b1-account-deletion-storage.md): what is deleted, that it cannot be undone, the
 * typed confirmation and a proof made now that it is the person — the password, or a one-time code the server has sent to
 * the account's e-mail (P5 remediation: a recent sign-in is no proof). The server decides; this form only collects them.
 * The server deletes the files first and the account last; until it answers «deleted» nothing is called done, and a
 * failed step can be repeated safely. After it: this device's copy of the account is erased and the person is signed out.
 * F2-B: the code is offered only where auth letters can be sent; an account without a password there sets one first.
 */
export function DeleteAccountDialog({ isOpen, onClose, resuming = false, onNeedPassword }: Props) {
  const { dict, lang, showToast } = useApp();
  const t = dict.account.deletion;
  const { user, signOut } = useAuth();
  const router = useRouter();
  // AUTH 2.0: what the server allows here (auth letters, the bot check); nothing is offered before it answers
  const caps = useAuthCapabilities();
  const proof = deletionProof(Boolean(user?.hasPassword), caps.email);
  const siteKey = caps.captchaSiteKey;
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  /** the bot check's one-time token for one request to the server (a fresh widget follows); none without a site key */
  const takeCaptcha = (): { captchaToken?: string } => {
    if (!siteKey) return {};
    const token = captchaToken;
    setCaptchaToken(null);
    setCaptchaReset((n) => n + 1);
    return token ? { captchaToken: token } : {};
  };
  const captchaMissing = Boolean(siteKey) && !captchaToken;
  const [phrase, setPhrase] = useState("");
  const [password, setPassword] = useState("");
  const [method, setMethod] = useState<DeletionProofMode>(proof.initial);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPhrase("");
    setPassword("");
    setCode("");
    setCodeSent(false);
    setMethod(proof.initial);
    setError(null);
    setLeft(null);
  }, [isOpen, proof.initial, caps.loaded]);

  const confirmed = phrase.trim() === t.phrase;
  const showError = (body: { error?: string }, status: number) => {
    setError((body.error && body.error in t.errors ? body.error : status === 429 ? "rate_limited" : "generic") as ErrorKey);
  };

  const sendCode = async () => {
    if (busy || !confirmed || !user || captchaMissing) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ confirm: phrase.trim(), action: "send_code", ...takeCaptcha() }),
      });
      const body = (await res.json().catch(() => ({}))) as { challenge?: string; error?: string };
      if (res.ok && body.challenge === "sent") {
        setCodeSent(true);
        setCode("");
      } else showError(body, res.status);
    } catch {
      setError("unavailable");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // no proof possible yet (a password must be set first): the server is never asked
    if (busy || !confirmed || !user || !caps.loaded || method === "set_password") return;
    setBusy(true);
    setError(null);
    // AC-4a (the deletion contract, lib/storage/account-deletion.ts): «pending» is written down before the server is asked,
    // so this device can tell afterwards that it asked; when that cannot be written (storage full) the deletion does not start
    if (!AppStorage.reserveAccountDeletion(user.id)) {
      setError("device_storage_full");
      setBusy(false);
      return;
    }
    const userId = user.id;
    let answer: DeletionAnswer = "unknown";
    let body: { state?: string; error?: string; listed?: number; gone?: number } = {};
    let status = 0;
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        // the bot check guards the auth server's password check (a code is checked without it)
        body: JSON.stringify({ confirm: phrase.trim(), ...(method === "password" ? { ...(password ? { password } : {}), ...takeCaptcha() } : code.trim() ? { code: code.trim() } : {}) }),
      });
      status = res.status;
      body = (await res.json().catch(() => ({}))) as typeof body;
      answer = classifyDeletionResponse(status, body);
      // 401: no valid session at the route — ended, or the account is gone. The session's own token asks the auth server.
      if (answer === "check_session") answer = await askSession();
    } catch {
      answer = "unknown"; // no answer: the request may or may not have reached the server
    }
    try {
      if (answer === "deleted") {
        // the confirmation is written before the sign-out removes the session — the only other way to ask the server later
        const kept = confirmationKept(await confirmServerDeletion(userId));
        // from the sign-out until /login the shell keeps «do not close the page» on screen instead of sending the
        // now-guest tab to the sign-in screen while this device's copy is still being erased (lib/auth/local-erase.ts)
        setLocalEraseRunning(true);
        let leaving = false;
        try {
          // signed out: no tab of this device writes the account again. When neither store took the confirmation, the
          // session cannot be kept either (it would keep the deleted account the active space, taking writes); signing out
          // frees the room it took, and the confirmation is written again
          await signOut().catch(() => undefined);
          const remembered = kept || AppStorage.markAccountDeleted(userId);
          const erasedHere = await eraseAfterServerDeletion(userId);
          if (erasedHere) AppStorage.cancelAccountDeletion(userId);
          // never a local success that did not happen. Not remembered and not erased: the pending record stays, so this
          // device offers erasing its copy as one whose result it does not know (A2); the person is told so now
          showToast(erasedHere ? t.done : remembered ? t.doneCopyLeft : t.doneNotRemembered);
          router.replace("/login");
          leaving = true; // the shell ends the erase state once the tab is on /login
        } finally {
          if (!leaving) setLocalEraseRunning(false);
        }
        return;
      }
      if (answer === "refused") AppStorage.cancelAccountDeletion(userId); // the account lives on
      // in progress on the server or unknown: «pending» stays (it gives no right); the session stays to ask with
      if (answer === "unknown") setError("result_unknown");
      else showError(body, status);
      setLeft(typeof body.listed === "number" && typeof body.gone === "number" ? Math.max(0, body.listed - body.gone) : null);
    } finally {
      setBusy(false);
    }
  };

  /** 401 at the route: the auth server is asked about the session's own token. Gone → deleted; anything else → unknown. */
  const askSession = async (): Promise<DeletionAnswer> => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return "unknown";
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return "unknown";
      const check = await supabase.auth.getUser(token);
      if (check.data.user) return "unknown"; // the account exists, yet the route refused the session: not a refusal of the deletion
      const e = check.error as { code?: string; message?: string } | null;
      return e && (e.code === "user_not_found" || /sub claim in JWT does not exist/i.test(e.message || "")) ? "deleted" : "unknown";
    } catch {
      return "unknown";
    }
  };

  const proofLead = method === "set_password" ? t.proofLeadSetPassword : proof.canSwitch ? t.proofLead : method === "code" ? t.proofLeadCode : t.proofLeadPassword;

  return (
    <Modal isOpen={isOpen} onClose={busy ? () => undefined : onClose} title={t.title} subtitle={t.lead} closeLabel={t.cancel} size="sm" sheetOnMobile
      data-testid="delete-account-dialog">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <input type="email" name="email" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
        {resuming && (
          <p className="rounded-xl border border-vi/40 bg-pri/20 p-3 text-xs text-tx" data-testid="delete-account-resuming">{t.unfinished}</p>
        )}

        {/* what goes, and that it cannot come back */}
        <div className="space-y-2 rounded-xl border border-line bg-s2/40 p-3.5">
          <p className="text-xs font-semibold text-tx">{t.willDelete}</p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-mu">
            {[t.item1, t.item2, t.item3, t.item4, t.item5].map((x) => <li key={x}>{x}</li>)}
          </ul>
        </div>
        <div className="flex gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3.5 text-xs text-danger" data-testid="delete-account-irreversible">
          <AlertTriangle size={16} className="mt-px shrink-0" aria-hidden="true" />
          <p>{t.irreversible}</p>
        </div>
        <div className="space-y-1.5 text-xs text-mu">
          <p>{t.devices}</p>
          <p data-testid="delete-account-backups">{t.backups}</p>
        </div>

        {/* the typed word: never an accidental click */}
        <label className="block space-y-1.5 text-xs">
          <span className="font-semibold text-tx">{t.typeLabel}</span>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className="input w-full text-sm" autoComplete="off" spellCheck={false}
            autoCapitalize="characters" data-testid="delete-account-phrase" disabled={busy} />
        </label>

        {/* a proof made now that it is the person */}
        {!caps.loaded ? (
          <p className="text-xs text-mu" data-testid="delete-account-proof-loading">{t.working}</p>
        ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-mu" data-testid="delete-account-proof-lead">{proofLead}</p>
          {method === "password" && (
            <PasswordInput label={t.password} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password"
              showLabel={dict.account.password.show} hideLabel={dict.account.password.hide} data-testid="delete-account-password" />
          )}
          {method === "code" && (
            <div className="space-y-2" data-testid="delete-account-code-block">
              {codeSent && (
                <p className="text-xs text-mu" data-testid="delete-account-code-sent">{t.codeSent.replace("{email}", user?.email ?? "")}</p>
              )}
              {codeSent && (
                <label className="block space-y-1.5 text-xs">
                  <span className="text-mu">{t.codeLabel}</span>
                  <input value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 10))} className="input w-full text-sm tracking-widest"
                    inputMode="numeric" autoComplete="one-time-code" spellCheck={false} data-testid="delete-account-code" disabled={busy} />
                </label>
              )}
              <Button variant="secondary" size="sm" onClick={sendCode} disabled={!confirmed || busy || captchaMissing} data-testid="delete-account-send-code">
                {codeSent ? t.resendCode : t.sendCode}
              </Button>
            </div>
          )}
          {method === "set_password" && (
            <div className="space-y-2.5 rounded-xl border border-line bg-s2/40 p-3.5" data-testid="delete-account-needs-password">
              <p className="text-xs text-tx">{t.needPassword}</p>
              <Button variant="secondary" size="sm" onClick={() => onNeedPassword?.()} disabled={busy || !onNeedPassword} data-testid="delete-account-set-password">
                <KeyRound size={14} aria-hidden="true" className="mr-1.5 inline" />
                {dict.account.password.create}
              </Button>
            </div>
          )}
          {proof.canSwitch && (
            <button type="button" className="text-xs text-vi underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none" disabled={busy}
              onClick={() => { setMethod(method === "password" ? "code" : "password"); setError(null); }} data-testid="delete-account-switch-proof">
              {method === "password" ? t.useCode : t.usePassword}
            </button>
          )}
          {(method === "password" || (method === "code" && !codeSent)) && (
            <TurnstileWidget siteKey={siteKey} onToken={setCaptchaToken} resetKey={captchaReset} language={lang === "en" ? "en" : "ru"}
              unavailableText={dict.auth.errors.captchaUnavailable} />
          )}
        </div>
        )}

        <div aria-live="polite">
          {busy && <p className="text-xs text-mu" data-testid="delete-account-working">{t.working}</p>}
          {error && (
            <div role="alert" className="space-y-1 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger" data-testid="delete-account-error"
              data-code={error}>
              <p>{t.errors[error]}</p>
              {left !== null && left > 0 && <p data-testid="delete-account-left">{t.left.replace("{n}", String(left))}</p>}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose} disabled={busy}>{t.cancel}</Button>
          <Button type="submit" variant="danger" disabled={!confirmed || busy || !caps.loaded || method === "set_password" || (method === "code" && !codeSent) || (method === "password" && captchaMissing)}
            data-testid="delete-account-submit">
            {error ? t.retry : t.submit}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
