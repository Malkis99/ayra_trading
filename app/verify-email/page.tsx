"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Check, KeyRound, Loader2, MailCheck, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { useAuthCapabilities } from "@/lib/auth/use-auth-capabilities";
import { postLoginRouterUrl } from "@/lib/auth/routing";
import { authTabChannel } from "@/lib/auth/tab-channel";
import { maskEmail, readDraft, removeDraft, resendWaitLeft, updateDraft, withResendBlock, type RegistrationDraft } from "@/lib/auth/registration-draft";
import { formatString } from "@/lib/i18n";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { AuthLangSwitch, AuthLogo, authLinkBtn, authPrimaryBtn, authSecondaryBtn } from "@/components/auth/AuthChrome";
import { UniverseCard, UniverseLoader, UniverseScreen } from "@/components/universe/UniverseBackdrop";

const primaryBtn = authPrimaryBtn;
const secondaryBtn = authSecondaryBtn;
const linkBtn = authLinkBtn;

/**
 * AUTH-PR2: the code from the sign-up letter, after (or during) the onboarding. Confirm email stays ON: until this code
 * is accepted there is no session, so nothing reaches the cloud. Accepted → the post-login router, which applies the
 * registration draft only for the e-mail the Auth server confirmed (lib/auth/registration-bind.ts).
 */
export default function VerifyEmailPage() {
  const router = useRouter();
  const { dict, lang } = useApp();
  const auth = dict.auth;
  const v = auth.verify;
  const { authState, verifyOtp, resendSignupCode } = useAuth();
  const caps = useAuthCapabilities();

  const [draft, setDraft] = useState<RegistrationDraft | null | undefined>(undefined);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [retryAfter, setRetryAfter] = useState<number | null>(null);
  const [wait, setWait] = useState(0);
  const [askDiscard, setAskDiscard] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const d = readDraft();
    setDraft(d);
    if (d) setWait(resendWaitLeft(d));
  }, []);

  // signed in (here, in another tab, or by a code on /login): the router decides; the draft is applied there
  useEffect(() => {
    if (authState === "authenticated") router.replace(postLoginRouterUrl());
  }, [authState, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (authState === "loading" || authState === "authenticated" || draft === undefined) {
    return <UniverseLoader label={auth.continueLoading} />;
  }

  if (!draft) {
    return (
      <UniverseScreen>
        <AuthLangSwitch />
        <UniverseCard className="space-y-4 text-center">
          <AuthLogo compact />
          <div data-testid="verify-no-draft" className="space-y-4">
          <AlertCircle className="mx-auto h-8 w-8 text-vi" aria-hidden="true" />
          <h1 className="font-serif text-xl font-bold text-tx">{v.noDraftTitle}</h1>
          <p className="text-sm text-mu">{v.noDraftText}</p>
          <button type="button" className={primaryBtn} onClick={() => router.replace("/login?register=1")}>
            {v.registerAgain}
          </button>
          <button type="button" className={secondaryBtn} onClick={() => router.replace("/login")}>
            {v.signIn}
          </button>
          </div>
        </UniverseCard>
      </UniverseScreen>
    );
  }

  const cleanCode = code.replace(/\D/g, "");
  const validCode = cleanCode.length >= 6 && cleanCode.length <= 8;
  const siteKey = caps.captchaSiteKey;
  const captchaMissing = Boolean(siteKey) && !captchaToken;
  const onboardingDone = draft.onboarding.status === "done";

  const showError = (key: string | undefined, seconds?: number) => {
    setErrorKey(key || "genericError");
    setRetryAfter(seconds ?? null);
    // AUTH-PR3: «asked too soon» — the button waits as long as the auth server says (no repeated clicks), and the
    // limit is kept in the draft so a reload does not lift it. Not stored (storage refused, the draft gone): it still
    // holds in this page; the wait shown is never shorter than what is already known.
    if (key === "resendTooSoon" || key === "rateLimitExceeded") {
      const secs = Math.max(seconds ?? 60, 1);
      const stored = draft ? updateDraft(draft.id, (d) => withResendBlock(d, secs)) : null;
      if (stored) setDraft(stored);
      setWait((w) => Math.max(w, stored ? resendWaitLeft(stored) : secs));
    }
    // a wrong or expired code: back in the field, selected, to type the right one
    if (key === "invalidOrExpiredCode") requestAnimationFrame(() => { codeRef.current?.focus(); codeRef.current?.select(); });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!validCode) return showError("invalidOrExpiredCode");
    setErrorKey(null);
    setLoading(true);
    // consent was given on the registration form
    const res = await verifyOtp(draft.email, cleanCode, true);
    setLoading(false);
    if (!res.success) return showError(res.errorKey);
    authTabChannel.broadcast("AUTH_SIGNED_IN");
    router.replace(postLoginRouterUrl());
  };

  const resend = async () => {
    if (loading || wait > 0 || captchaMissing) return;
    setErrorKey(null);
    setLoading(true);
    const token = siteKey ? captchaToken : null;
    if (siteKey) {
      setCaptchaToken(null);
      setCaptchaReset((n) => n + 1);
    }
    const res = await resendSignupCode(draft.email, token);
    setLoading(false);
    if (!res.success) return showError(res.errorKey, res.errorDetails?.retryAfterSeconds);
    const next = updateDraft(draft.id, (d) => ({ ...d, codeSentAt: new Date().toISOString() }));
    if (next) setDraft(next);
    // never shorter than a «not before» the server gave earlier
    setWait(Math.max(60, next ? resendWaitLeft(next) : 0));
  };

  const discard = () => {
    removeDraft();
    router.replace("/login");
  };

  const errorText = !errorKey
    ? null
    : errorKey === "resendTooSoon"
    ? formatString(auth.errors.resendTooSoon, { seconds: retryAfter ?? 60 })
    : auth.errors[errorKey as keyof typeof auth.errors] || auth.errors.genericError;

  return (
    <UniverseScreen>
      <AuthLangSwitch />
      <UniverseCard>
        <div data-testid="verify-email">
        <AuthLogo compact />
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-vi/40 bg-vi/15 text-vi motion-safe:animate-[ayraPop_300ms_ease-out]">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-[22px] font-bold leading-tight text-tx sm:text-[28px]">{v.title}</h1>
          <p data-testid="verify-sent-to" className="mt-2 break-words text-sm text-mu">
            {formatString(v.sentTo, { email: maskEmail(draft.email) })}
          </p>
        </div>

        {!onboardingDone && (
          <div data-testid="verify-awakening-pending" className="mb-5 space-y-2 rounded-xl border border-vi/30 bg-vi/10 p-3.5 text-sm text-tx">
            <p>{v.awakeningPending}</p>
            <button type="button" onClick={() => router.push("/awakening")} className="inline-flex items-center gap-1.5 font-semibold text-vi hover:underline">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {v.backToAwakening}
            </button>
          </div>
        )}

        {errorText && (
          <div role="alert" data-testid="verify-error" className="mb-5 flex items-start gap-2.5 rounded-xl border border-short/40 bg-short/10 p-3.5 text-sm text-tx motion-safe:animate-[ayraFade_200ms_ease-out]">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-short" aria-hidden="true" />
            <span>{errorText}</span>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="verify-code" className="mb-2 block text-center text-xs font-semibold uppercase tracking-wider text-mu">
              {v.codeLabel}
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-mu" aria-hidden="true" />
              <input
                ref={codeRef}
                id="verify-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder={auth.otpPlaceholder}
                disabled={loading}
                autoFocus
                aria-invalid={errorKey === "invalidOrExpiredCode"}
                className="h-14 w-full rounded-xl border border-edge bg-field/80 pl-12 pr-4 text-center font-mono text-xl tracking-[0.4em] text-tx placeholder:text-mu/40 focus:border-vi focus:outline-none focus:ring-2 focus:ring-vi/50 disabled:opacity-50"
              />
            </div>
            <p className="mt-2 text-center text-[11px] leading-snug text-mu">{auth.checkMailHint}</p>
          </div>

          <button type="submit" disabled={loading || !validCode} aria-busy={loading} className={primaryBtn} data-testid="verify-submit">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : (<><span>{auth.confirmBtn}</span><Check className="h-4 w-4" aria-hidden="true" /></>)}
          </button>

          {caps.email ? (
            <>
              {wait === 0 && (
                <TurnstileWidget siteKey={siteKey} onToken={setCaptchaToken} resetKey={captchaReset} language={lang === "en" ? "en" : "ru"}
                  unavailableText={auth.errors.captchaUnavailable} />
              )}
              <button type="button" onClick={resend} disabled={loading || wait > 0 || captchaMissing} className={secondaryBtn} data-testid="verify-resend">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span className="tabular-nums">{wait > 0 ? formatString(auth.resendIn, { seconds: wait }) : auth.resendNow}</span>
              </button>
            </>
          ) : (
            caps.loaded && <p className="text-center text-xs text-mu" data-testid="verify-email-closed">{v.emailClosed}</p>
          )}
        </form>

        <p className="mt-5 text-center text-xs leading-relaxed text-mu">{v.noCodeHint}</p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <button type="button" className={linkBtn} onClick={() => router.push("/login")}>{v.signIn}</button>
          <button type="button" className={linkBtn} onClick={() => router.push("/login?forgot=1")}>{v.forgot}</button>
          <button type="button" className={linkBtn} onClick={() => router.push("/login?register=change")} data-testid="verify-change-email">{v.changeEmail}</button>
          {onboardingDone && (
            <button type="button" className={linkBtn} onClick={() => router.push("/awakening")}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {v.backToAwakening}
            </button>
          )}
        </div>

        <div className="mt-6 border-t border-line/50 pt-4 text-center">
          <p className="text-[11px] leading-snug text-mu">{v.localNote}</p>
          {!askDiscard ? (
            <button type="button" className={`${linkBtn} mt-2`} onClick={() => setAskDiscard(true)} data-testid="verify-discard">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {v.discard}
            </button>
          ) : (
            <div role="alertdialog" aria-label={v.discard} className="mt-3 space-y-2 rounded-xl border border-short/40 bg-short/10 p-3 text-xs text-tx">
              <p>{v.discardConfirm}</p>
              <div className="flex justify-center gap-2">
                <button type="button" onClick={discard} className="rounded-lg bg-short/80 px-3 py-1.5 font-semibold text-white hover:bg-short" data-testid="verify-discard-yes">{v.discardYes}</button>
                <button type="button" onClick={() => setAskDiscard(false)} className="rounded-lg border border-edge px-3 py-1.5 font-semibold">{v.discardNo}</button>
              </div>
            </div>
          )}
        </div>
        </div>
      </UniverseCard>
    </UniverseScreen>
  );
}
