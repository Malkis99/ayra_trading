"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { createSupabaseBrowserClient, createSupabaseCheckClient } from "@/lib/supabase/browser";
import { isAlreadyRegistered, passwordProblem, passwordUpdateErrorKey, signInErrorKey } from "./password";
import { isE2EMockEnabled, getSupabaseEnv } from "@/lib/supabase/config";
import { mapSupabaseError, type SanitizedErrorInfo } from "./error-sanitizer";
import { authTabChannel } from "./tab-channel";
import { AuthGeneration } from "./auth-generation";
import { SharedProfileRead, type ProfileAnswer } from "./profile-read";
import { spaceTabChannel } from "./space-channel";
import { AppStorage, GUEST_SPACE_ID } from "@/lib/storage";
import { ageGroupErrorKey, isAgeGroup } from "./age-group";
import { confirmServerDeletion } from "@/lib/storage/account-deletion";
import { SESSION_MARK_MAX_AGE_S, joinVerifiedReading, mergeSessionEconomy, sessionEconomyOf, tokenClaims, type SessionEconomy } from "@/lib/economy-mode";
import {
  getMockState,
  setMockState,
  getMockAccounts,
  saveMockAccount,
  getMockProfile,
  mockProfileFor,
  mockIsNicknameAvailable,
  mockSetNickname,
  mockSetAgeGroup,
  type MockUser,
  type MockProfile,
} from "./mock-auth";

export type AuthState = "loading" | "guest" | "authenticated";

/** Result of the last cloud profile read: "missing" = no row, "error" = the read failed (retry). */
export type ProfileStatus = "idle" | "loading" | "loaded" | "missing" | "error";

/** Why the last profile read failed (diagnostics only; no tokens or personal data). */
export interface ProfileLoadError {
  status: number | null;
  code: string | null;
  message: string;
}

export interface UserProfile {
  id: string;
  nickname: string | null;
  locale: "ru" | "en";
  timezone: string;
  age_group: string | null;
  minor_mode: boolean;
  consent_at: string | null;
  consent_version: string | null;
  created_at: string;
  updated_at: string;
  /** Last nickname change after onboarding; present once migration 0003 is applied. */
  nickname_changed_at?: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  created_at?: string;
  /** The account has a password (set in Settings or by «Forgot password»); accounts made by the e-mail code have none. */
  hasPassword?: boolean;
  /**
   * The owner role: `app_metadata.ayra_role === "owner"`. app_metadata is changed only on the server (SQL in the
   * Supabase panel), never by the user, and comes signed in the session, so it cannot be switched on from the app.
   */
  isOwner?: boolean;
}

/** Supabase session user -> AuthUser. `has_password` is a UI hint in user_metadata, not a security check. */
function toAuthUser(u: {
  id: string;
  email?: string | null;
  created_at?: string;
  user_metadata?: Record<string, unknown> | null;
  app_metadata?: Record<string, unknown> | null;
}): AuthUser {
  return {
    id: u.id,
    email: u.email || "",
    created_at: u.created_at,
    hasPassword: u.user_metadata?.has_password === true,
    isOwner: u.app_metadata?.ayra_role === "owner",
  };
}

/** set_age_group's answer and the profile read back after it (null: not read; the server's group wins). */
export type AgeGroupSaveResult = { success: boolean; errorKey?: string; server?: Pick<UserProfile, "age_group" | "minor_mode"> | null };

/** AUTH-PR1: a Turnstile token for the Auth server's bot check, only when there is one (no token: the request as before). */
export const captchaOption = (token?: string | null): { captchaToken?: string } => (token ? { captchaToken: token } : {});

export type SetPasswordResult = { success: boolean; errorKey?: string; errorDetails?: SanitizedErrorInfo };
export type AuthResult = SetPasswordResult;

/** e2e auth mock only: codes the mock accepts (the real server sends its own). */
const MOCK_VALID_CODES = new Set(["123456", "000000", "1234567", "12345678"]);

interface AuthContextType {
  authState: AuthState;
  loadingTimedOut: boolean;
  user: AuthUser | null;
  profile: UserProfile | null;
  profileStatus: ProfileStatus;
  profileError: ProfileLoadError | null;
  activeSpaceId: string;
  /** True once local storage and providers have actually switched to activeSpaceId. */
  isSpaceReady: boolean;
  isLoading: boolean;
  isGuest: boolean;
  isConfigured: boolean;
  /** Not signed in and did not choose "continue without signing in": sees only public content. */
  isPublicVisitor: boolean;
  /**
   * Q4.5-1: the economy mark of the signed-in account's session (`app_metadata.ayra_economy`, written only by the server)
   * with where it came from and when the token expires. null when signed out or with the e2e auth mock.
   */
  sessionEconomy: SessionEconomy | null;
  /**
   * Q4.5-2: the auth session generation (lib/auth/auth-generation.ts) — it changes on a sign-out, another account's
   * sign-in and a new sign-in of the same account. The game binds every economy request to it (lib/economy-scope.ts).
   */
  authGeneration: number;
  guestDismissed: boolean;
  setGuestDismissed: (val: boolean) => void;
  lateSignInNotice: boolean;
  dismissLateSignInNotice: () => void;
  explicitGuestChosen: boolean;
  chooseGuestExplicitly: () => void;
  lastRouteReason: string | null;
  reportRouteReason: (reason: string) => void;
  /** E-mail + password; no e-mail is sent. */
  /** AUTH-PR1: `captchaToken` — a one-time Turnstile token, checked by the Auth server when its bot check is on. */
  signInWithPassword: (email: string, password: string, captchaToken?: string | null) => Promise<AuthResult>;
  /** E-mail + password + consent; the e-mail is then confirmed with the code (verifyOtp). */
  signUpWithPassword: (email: string, password: string, consentAccepted: boolean, captchaToken?: string | null) => Promise<AuthResult & { signedIn?: boolean }>;
  resendSignupCode: (email: string, captchaToken?: string | null) => Promise<AuthResult>;
  requestPasswordReset: (email: string, captchaToken?: string | null) => Promise<AuthResult>;
  completePasswordReset: (email: string, code: string, newPassword: string) => Promise<AuthResult>;
  verifyOtp: (
    email: string,
    token: string,
    consentAccepted?: boolean
  ) => Promise<{ success: boolean; errorKey?: string; errorDetails?: SanitizedErrorInfo }>;
  signOut: () => Promise<void>;
  /** Creates (no currentPassword) or changes the password of the signed-in account. Sends no e-mail. */
  setPassword: (newPassword: string, currentPassword?: string, captchaToken?: string | null) => Promise<SetPasswordResult>;
  /** AUTH-PR2: the session's e-mail as the Auth server answers it now, only when that server says it is confirmed. */
  fetchConfirmedEmail: () => Promise<string | null>;
  /**
   * AUTH-PR3: whether the signed-in account's e-mail is confirmed, as the Auth server answers it now (never a local
   * copy). null: unknown (no answer, an error) — nothing is shown then.
   */
  fetchEmailStatus: () => Promise<{ confirmedAt: string | null } | null>;
  checkNicknameAvailable: (nickname: string) => Promise<boolean>;
  saveNickname: (nickname: string) => Promise<{ success: boolean; errorKey?: string }>;
  /** The account's age group through set_age_group (0026: the only way; 24 hours between changes, into 16–17 at once). */
  saveAgeGroup: (group: string) => Promise<AgeGroupSaveResult>;
  refreshProfile: () => Promise<void>;
  suggestAvailableNickname: (baseNick: string) => Promise<string>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Server errors of a nickname update -> dictionary keys (unique, format check, 14-day rule from migration 0003). */
export function nicknameErrorKey(code: string | null | undefined, message: string | null | undefined): string {
  if (code === "23505") return "errorNicknameTaken";
  if (code === "23514") return "errorLatin";
  if (/nickname_change_cooldown/.test(message ?? "")) return "nicknameCooldown";
  return "genericError";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionEconomy, setSessionEconomy] = useState<SessionEconomy | null>(null);
  const [authGeneration, setAuthGeneration] = useState(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileStatus, setProfileStatus] = useState<ProfileStatus>("idle");
  const [profileError, setProfileError] = useState<ProfileLoadError | null>(null);
  const [guestDismissed, setGuestDismissedState] = useState(false);
  const [explicitGuestChosen, setExplicitGuestChosen] = useState(false);
  const [lateSignInNotice, setLateSignInNotice] = useState(false);
  const [lastRouteReason, setLastRouteReason] = useState<string | null>(null);

  const prevAuthStateRef = useRef<AuthState>("loading");
  // which sign-in a late answer belongs to (a sign-out, another account or a new session of the same one ends it)
  const authGenerationRef = useRef(new AuthGeneration());
  const observeSession = useCallback((session: Parameters<AuthGeneration["observe"]>[0]) => {
    const generation = authGenerationRef.current.observe(session);
    setAuthGeneration(generation);
    return generation;
  }, []);

  const envInfo = getSupabaseEnv();
  const mockMode = isE2EMockEnabled();

  const setGuestDismissed = (val: boolean) => {
    setGuestDismissedState(val);
    try {
      AppStorage.setItem("ayra_guest_dismissed", val ? "1" : "0");
    } catch {}
  };

  const dismissLateSignInNotice = () => {
    setLateSignInNotice(false);
  };

  const chooseGuestExplicitly = () => {
    setExplicitGuestChosen(true);
    setGuestDismissed(true);
    setAuthState("guest");
    setLoadingTimedOut(false);
  };

  // Derive ActiveSpace strictly from AuthState
  const activeSpaceId =
    authState === "authenticated" && user
      ? `account:${user.id}`
      : authState === "guest"
      ? GUEST_SPACE_ID
      : GUEST_SPACE_ID; // When loading, no storage writes occur

  const [readySpaceId, setReadySpaceId] = useState<string | null>(null);

  const switchSpaceTo = useCallback(async (targetState: AuthState, targetUserId: string | null) => {
    const oldSpaceId = AppStorage.getActiveSpaceId();
    const newSpaceId = targetState === "authenticated" && targetUserId ? `account:${targetUserId}` : GUEST_SPACE_ID;

    if (oldSpaceId !== newSpaceId) {
      await AppStorage.flushSpace(oldSpaceId);
      AppStorage.setUserId(targetState === "authenticated" ? targetUserId : null);
      spaceTabChannel.notifyLocal(oldSpaceId, newSpaceId);
      spaceTabChannel.broadcastSpaceChange(oldSpaceId, newSpaceId);
    } else {
      AppStorage.setUserId(targetState === "authenticated" ? targetUserId : null);
    }
  }, []);

  // Switches run one after another (each reads the space the previous one left), and only the latest marks its space
  // ready: a sign-out that comes while the switch into the account still flushes must not be overtaken by it (Q4.7-Б1)
  const switchQueueRef = useRef<Promise<void>>(Promise.resolve());
  const switchSeqRef = useRef(0);
  useEffect(() => {
    if (authState !== "loading") {
      const target = authState === "authenticated" && user ? `account:${user.id}` : GUEST_SPACE_ID;
      const seq = ++switchSeqRef.current;
      switchQueueRef.current = switchQueueRef.current
        .then(() => switchSpaceTo(authState, user ? user.id : null))
        .catch(() => undefined)
        .then(() => {
          if (seq === switchSeqRef.current) setReadySpaceId(target);
        });
    }
  }, [authState, user, switchSpaceTo]);

  useEffect(() => {
    try {
      const d = AppStorage.getItem("ayra_guest_dismissed");
      if (d === "1") setGuestDismissedState(true);
    } catch {}
  }, []);

  // the sign-in's first moments share one profile read (lib/auth/profile-read.ts)
  const profileReadRef = useRef(new SharedProfileRead());
  const loadProfile = useCallback(
    // stillCurrent: whether the sign-in this read was started for is still the current one (a late answer after a
    // sign-out or another sign-in changes nothing). generation: the sign-in it belongs to; reads of the same account in the
    // same generation share one request (none given: an explicit refresh or the read after a save, always a new request).
    async (userId: string, stillCurrent: () => boolean = () => true, generation?: number) => {
      if (mockMode) {
        const { profile: mProfile } = getMockState();
        setProfile(mProfile);
        setProfileStatus(mProfile ? "loaded" : "missing");
        return mProfile;
      }

      const fail = (err: ProfileLoadError) => {
        if (!stillCurrent()) return null;
        setProfileError(err);
        setProfileStatus((s) => (s === "loaded" ? s : "error"));
        return null;
      };

      const supabase = createSupabaseBrowserClient();
      if (!supabase) return fail({ status: null, code: null, message: "Supabase client not configured" });

      setProfileStatus((s) => (s === "loaded" ? s : "loading"));
      try {
        // No row is a normal state (new account, nickname not chosen yet), not an error.
        const { data, error, status } = await profileReadRef.current.read(userId, generation, async (): Promise<ProfileAnswer> => {
          const answer = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
          return { data: answer.data, error: answer.error, status: answer.status ?? null };
        });
        if (!stillCurrent()) return null;
        if (error) return fail({ status: status ?? null, code: error.code ?? null, message: error.message ?? "" });
        setProfileError(null);
        if (!data) {
          setProfile(null);
          setProfileStatus("missing");
          return null;
        }
        const prof = data as UserProfile;
        setProfile(prof);
        setProfileStatus("loaded");
        return prof;
      } catch (e) {
        return fail({ status: null, code: "network", message: e instanceof Error ? e.message : String(e) });
      }
    },
    [mockMode]
  );

  // Unified session listener and AuthState manager
  useEffect(() => {
    let isMounted = true;

    // ~1.5s timeout guard: show "Checking login..." banner if still loading
    const timer = setTimeout(() => {
      if (isMounted && prevAuthStateRef.current === "loading") {
        setLoadingTimedOut(true);
      }
    }, 1500);

    // generation: the session this sign-in was seen in (observeSession). The profile read is awaited; if the session ended
    // meanwhile (a sign-out, another account, a new sign-in), its answer must not bring the account back: a late
    // "authenticated" after the sign-out left the app signed in with no user (no redirect to /login, the old profile shown).
    // restoring: the page load re-announcing the stored session (getSession, INITIAL_SESSION, SIGNED_IN); only these share
    // one profile read (lib/auth/profile-read.ts). A refreshed token or updated user reads the profile again, as before.
    const updateToAuthenticated = async (u: AuthUser, generation?: number, restoring = false) => {
      const current = () => generation === undefined || authGenerationRef.current.isCurrent(generation);
      if (!isMounted || !current()) return;
      setUser(u);
      const loadedProfile = await loadProfile(u.id, current, restoring ? generation : undefined);

      if (!isMounted || !current()) return;

      const wasLoading = prevAuthStateRef.current === "loading";
      const wasGuest = prevAuthStateRef.current === "guest";

      setAuthState("authenticated");
      setLoadingTimedOut(false);

      if (wasGuest && explicitGuestChosen) {
        setLateSignInNotice(true);
      }

      // Where to go after sign-in is decided only by /auth/continue (lib/auth/routing.ts).
      prevAuthStateRef.current = "authenticated";
    };

    const updateToGuest = () => {
      setUser(null);
      setProfile(null);
      setProfileStatus("idle");
      setAuthState("guest");
      setLoadingTimedOut(false);
      prevAuthStateRef.current = "guest";
    };

    if (mockMode) {
      clearTimeout(timer);
      const { user: mUser } = getMockState();
      if (mUser) {
        updateToAuthenticated(mUser);
      } else {
        updateToGuest();
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        clearTimeout(timer);
        updateToGuest();
      } else {
        // 1. Initial session check (getInitialSession)
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (!isMounted || authGenerationRef.current.isEnded(session)) return;
          const generation = observeSession(session);
          if (session?.user) {
            const u = toAuthUser(session.user);
            // every reading is joined to what is known (an older one never takes a mark back: mergeSessionEconomy)
            setSessionEconomy((prev) => mergeSessionEconomy(prev, sessionEconomyOf(session, "cached")));
            updateToAuthenticated(u, generation, true);
            // The stored session may hold old user data (a password set on another device, the owner role just given) and,
            // when its token is old, an old economy mark (the mark lives only in tokens, Q4.5-2). A token older than
            // SESSION_MARK_MAX_AGE_S is refreshed: the auth server issues one now (its hook reads the state). A younger one
            // is verified as it is (getUser with exactly this token) — its mark is at most that old.
            const iat = tokenClaims(session.access_token)?.iat;
            const old = typeof iat !== "number" || Date.now() / 1000 - iat > SESSION_MARK_MAX_AGE_S;
            // Q4.7-Б1: the auth server says this account no longer exists (it was deleted on another device): nothing is written
            // into its space here again, this device signs out, and the person is offered to erase the copy kept here
            const accountGone = (error: { code?: string; message?: string } | null) =>
              !!error && (error.code === "user_not_found" || /sub claim in JWT does not exist/i.test(error.message || ""));
            // AC-4a: the confirmation (both stores) is written before the sign-out removes the session that proved it
            const markGone = () => {
              void confirmServerDeletion(session.user.id)
                .catch(() => undefined)
                .finally(() => void supabase.auth.signOut({ scope: "local" }).catch(() => undefined));
            };
            // AC-4a: a «pending» deletion record of this account from before this check is answered by it when the auth
            // server says the account exists (the deletion was refused or never reached the server)
            const pendingBefore = AppStorage.pendingDeletions().includes(session.user.id);
            const answer: Promise<{ session: typeof session | null }> = old
              ? supabase.auth.refreshSession().then(async ({ data, error }) => {
                  // a refresh that fails cannot tell a deleted account from a signed-out one: ask about the token itself
                  if (!data.session && error) {
                    const check = await supabase.auth.getUser(session.access_token);
                    if (!check.data.user && accountGone(check.error)) markGone();
                  }
                  return { session: data.session };
                })
              : supabase.auth.getUser(session.access_token).then(({ data, error }) => {
                  if (!data.user && accountGone(error)) markGone();
                  return { session: data.user ? { ...session, user: data.user } : null };
                });
            answer
              .then(({ session: issued }) => {
                if (pendingBefore && issued?.user?.id === session.user.id) AppStorage.cancelAccountDeletion(session.user.id);
                // An answer for a session that is no longer the current one (a sign-out, another account, a new sign-in of
                // the same account) changes nothing: neither the user flags nor the economy reading.
                if (!isMounted || !issued?.user || issued.user.id !== session.user.id || !authGenerationRef.current.isCurrent(generation)) return;
                // the mark of the token the auth server just verified or issued; joinVerifiedReading keeps it to the same account
                setSessionEconomy((prev) => joinVerifiedReading(prev, sessionEconomyOf(issued, "verified")));
                const fresh = toAuthUser(issued.user);
                setUser((prev) =>
                  prev && prev.id === fresh.id && (prev.hasPassword !== fresh.hasPassword || prev.isOwner !== fresh.isOwner)
                    ? { ...prev, hasPassword: fresh.hasPassword, isOwner: fresh.isOwner }
                    : prev
                );
              })
              .catch(() => {});
          } else {
            updateToGuest();
          }
        });

        // 2. Auth state change listener (INITIAL_SESSION, SIGNED_IN, TOKEN_REFRESHED, SIGNED_OUT)
        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
          if (!isMounted || authGenerationRef.current.isEnded(session)) return;
          const generation = observeSession(session);
          if (session?.user) {
            const u = toAuthUser(session.user);
            const fresh = event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "USER_UPDATED";
            setSessionEconomy((prev) => mergeSessionEconomy(prev, sessionEconomyOf(session, fresh ? "verified" : "cached")));
            updateToAuthenticated(u, generation, event === "INITIAL_SESSION" || event === "SIGNED_IN");
          } else {
            setSessionEconomy(null);
            updateToGuest();
          }
        });

        return () => {
          isMounted = false;
          clearTimeout(timer);
          subscription.unsubscribe();
        };
      }
    }

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [mockMode, loadProfile, explicitGuestChosen, observeSession]);

  // Subscribe to cross-tab auth state changes
  useEffect(() => {
    const unsubscribe = authTabChannel.subscribe((msg) => {
      if (msg.type === "AUTH_SIGNED_IN" || msg.type === "AUTH_CLAIMED") {
        if (mockMode) {
          const { user: mUser, profile: mProfile } = getMockState();
          if (mUser) {
            setUser(mUser);
            setProfile(mProfile);
            setProfileStatus(mProfile ? "loaded" : "missing");
            setAuthState("authenticated");
          }
        } else {
          const supabase = createSupabaseBrowserClient();
          if (supabase) {
            const requestedIn = authGenerationRef.current.current;
            supabase.auth.getSession().then(({ data: { session } }) => {
              if (!authGenerationRef.current.isCurrent(requestedIn) || authGenerationRef.current.isEnded(session)) return;
              if (session?.user) {
                const generation = observeSession(session);
                const u = toAuthUser(session.user);
                setSessionEconomy((prev) => mergeSessionEconomy(prev, sessionEconomyOf(session, "cached")));
                setUser(u);
                loadProfile(session.user.id, () => authGenerationRef.current.isCurrent(generation));
                setAuthState("authenticated");
              }
            });
          }
        }
      } else if (msg.type === "AUTH_SIGNED_OUT") {
        observeSession(null);
        setSessionEconomy(null);
        setUser(null);
        setProfile(null);
        setAuthState("guest");
      }
    });

    return () => unsubscribe();
  }, [mockMode, loadProfile, observeSession]);

  const authRedirectUrl = () => {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    return siteUrl
      ? `${siteUrl.replace(/\/+$/, "")}/auth/callback`
      : typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback`
      : undefined;
  };

  const notConfigured = (): AuthResult => ({
    success: false,
    errorKey: "genericError",
    errorDetails: mapSupabaseError({ status: 500, message: "Supabase client not initialized" }),
  });

  const invalidEmail = (email: string): AuthResult | null =>
    !email || !email.includes("@")
      ? { success: false, errorKey: "invalidEmail", errorDetails: mapSupabaseError({ status: 400, message: "Invalid email address format" }) }
      : null;

  const passwordRuleError = (password: string): AuthResult | null => {
    const problem = passwordProblem(password);
    if (!problem) return null;
    const key = problem === "blank" ? "passwordBlank" : problem === "tooShort" ? "passwordTooShort" : "passwordTooLong";
    return { success: false, errorKey: key };
  };

  /** Sign in with e-mail and password. Sends no e-mail. */
  const signInWithPassword = async (email: string, password: string, captchaToken?: string | null): Promise<AuthResult> => {
    const bad = invalidEmail(email);
    if (bad) return bad;
    if (!password) return { success: false, errorKey: "passwordBlank" };

    if (mockMode) {
      const account = getMockAccounts()[email.toLowerCase()];
      if (!account || account.password !== password) {
        return { success: false, errorKey: "invalidCredentials", errorDetails: mapSupabaseError({ status: 400, message: "Invalid login credentials" }) };
      }
      if (!account.confirmed) {
        return { success: false, errorKey: "emailNotConfirmed", errorDetails: mapSupabaseError({ status: 400, message: "Email not confirmed" }) };
      }
      const { profile: stored } = getMockState();
      const mUser: MockUser = { id: account.id, email: account.email, created_at: account.created_at, hasPassword: true, mockPassword: account.password };
      const mProfile = stored && stored.id === account.id ? stored : getMockProfile(account.id) ?? mockProfileFor(account.id);
      setMockState(mUser, mProfile);
      setUser({ id: mUser.id, email: mUser.email, created_at: mUser.created_at, hasPassword: true });
      setProfile(mProfile);
      setProfileStatus("loaded");
      setAuthState("authenticated");
      return { success: true };
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return notConfigured();
    const { error } = await supabase.auth.signInWithPassword({ email, password, options: captchaOption(captchaToken) });
    if (error) {
      return { success: false, errorKey: signInErrorKey(error), errorDetails: mapSupabaseError(error, envInfo.truncatedReason) };
    }
    return { success: true };
  };

  /**
   * Sign up with e-mail and password; the e-mail is confirmed by the code from the letter (verifyOtp).
   * An e-mail that already has an account gets the same answer (the code screen), so registration never reveals it.
   */
  const signUpWithPassword = async (email: string, password: string, consentAccepted: boolean, captchaToken?: string | null): Promise<AuthResult & { signedIn?: boolean }> => {
    const bad = invalidEmail(email);
    if (bad) return bad;
    const rule = passwordRuleError(password);
    if (rule) return rule;
    if (!consentAccepted) {
      return { success: false, errorKey: "consentRequired", errorDetails: mapSupabaseError({ status: 400, message: "User consent required" }) };
    }

    if (mockMode) {
      if (!getMockAccounts()[email.toLowerCase()]) {
        saveMockAccount({ id: "mock-user-id-" + Date.now(), email, password, confirmed: false, created_at: new Date().toISOString() });
      }
      return { success: true };
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return notConfigured();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: authRedirectUrl(), data: { has_password: true }, ...captchaOption(captchaToken) },
    });
    if (error && !isAlreadyRegistered(error)) {
      const details = mapSupabaseError(error, envInfo.truncatedReason);
      const key = passwordUpdateErrorKey(error) === "tooShort" ? "passwordTooShort" : details.errorKey;
      return { success: false, errorKey: key, errorDetails: details };
    }
    // «Confirm email» off in the panel: Supabase signs in right away
    if (data?.session) {
      await supabase.from("profiles").update({ consent_at: new Date().toISOString(), consent_version: "1.0-draft" }).eq("id", data.session.user.id);
      return { success: true, signedIn: true };
    }
    return { success: true };
  };

  /** Sends the sign-up confirmation code again (also for «Email not confirmed» on sign-in). */
  const resendSignupCode = async (email: string, captchaToken?: string | null): Promise<AuthResult> => {
    const bad = invalidEmail(email);
    if (bad) return bad;
    if (mockMode) return { success: true };
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return notConfigured();
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: authRedirectUrl(), ...captchaOption(captchaToken) } });
    if (error) {
      const details = mapSupabaseError(error, envInfo.truncatedReason);
      return { success: false, errorKey: details.errorKey, errorDetails: details };
    }
    return { success: true };
  };

  /**
   * «Forgot password»: sends a code when the e-mail has an account. The answer is the same either way;
   * only a sending limit or no network is shown (they say nothing about the e-mail).
   */
  const requestPasswordReset = async (email: string, captchaToken?: string | null): Promise<AuthResult> => {
    const bad = invalidEmail(email);
    if (bad) return bad;
    if (mockMode) return { success: true };
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return notConfigured();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl(), ...captchaOption(captchaToken) });
    if (error) {
      const details = mapSupabaseError(error, envInfo.truncatedReason);
      if (["rateLimitExceeded", "resendTooSoon", "tooManyAttempts", "networkError"].includes(details.errorKey)) {
        return { success: false, errorKey: details.errorKey, errorDetails: details };
      }
    }
    return { success: true };
  };

  /** Code from the «Forgot password» letter + new password -> signed in here, every other device signed out. */
  const completePasswordReset = async (email: string, code: string, newPassword: string): Promise<AuthResult> => {
    const cleanCode = code.replace(/\D/g, "");
    if (cleanCode.length < 6 || cleanCode.length > 8) {
      return { success: false, errorKey: "invalidOrExpiredCode", errorDetails: mapSupabaseError({ status: 400, message: "Verification code must be 6 to 8 digits" }) };
    }
    const rule = passwordRuleError(newPassword);
    if (rule) return rule;

    if (mockMode) {
      const account = getMockAccounts()[email.toLowerCase()];
      if (!MOCK_VALID_CODES.has(cleanCode) || !account) {
        return { success: false, errorKey: "invalidOrExpiredCode", errorDetails: mapSupabaseError({ status: 400, message: "Invalid OTP token" }) };
      }
      saveMockAccount({ ...account, password: newPassword, confirmed: true });
      return signInWithPassword(email, newPassword);
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return notConfigured();
    const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: cleanCode, type: "recovery" });
    if (verifyError) {
      const details = mapSupabaseError(verifyError, envInfo.truncatedReason);
      return { success: false, errorKey: details.errorKey === "rateLimitExceeded" ? "tooManyAttempts" : "invalidOrExpiredCode", errorDetails: details };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword, data: { has_password: true } });
    if (error) {
      const key = passwordUpdateErrorKey(error);
      return {
        success: false,
        errorKey: key === "tooShort" ? "passwordTooShort" : key === "samePassword" ? "samePassword" : "genericError",
        errorDetails: mapSupabaseError(error, envInfo.truncatedReason),
      };
    }
    // Owner decision 4: after a reset every other device is signed out (in case the password leaked)
    await supabase.auth.signOut({ scope: "others" }).catch(() => {});
    return { success: true };
  };

  const verifyOtp = async (email: string, token: string, consentAccepted = true) => {
    const cleanToken = token ? token.replace(/\D/g, "") : "";
    if (!cleanToken || cleanToken.length < 6 || cleanToken.length > 8) {
      return {
        success: false,
        errorKey: "invalidOrExpiredCode",
        errorDetails: mapSupabaseError({ status: 400, message: "Verification code must be 6 to 8 digits" }),
      };
    }

    if (!consentAccepted) {
      return {
        success: false,
        errorKey: "consentRequired",
        errorDetails: mapSupabaseError({ status: 400, message: "User consent required" }),
      };
    }

    if (mockMode) {
      if (cleanToken === "999999") {
        return {
          success: false,
          errorKey: "invalidOrExpiredCode",
          errorDetails: mapSupabaseError({ status: 400, message: "Code has expired" }),
        };
      }
      if (cleanToken !== "123456" && cleanToken !== "000000" && cleanToken !== "1234567" && cleanToken !== "12345678") {
        return {
          success: false,
          errorKey: "invalidOrExpiredCode",
          errorDetails: mapSupabaseError({ status: 400, message: "Invalid OTP token" }),
        };
      }

      // The account registered on the sign-up tab (with its password); confirming the code marks it confirmed
      const account = getMockAccounts()[email.toLowerCase()] ?? {
        id: "mock-user-id-" + Date.now(),
        email,
        password: "",
        confirmed: true,
        created_at: new Date().toISOString(),
      };
      saveMockAccount({ ...account, confirmed: true });
      const mUser: MockUser = {
        id: account.id,
        email,
        created_at: account.created_at,
        hasPassword: Boolean(account.password),
        mockPassword: account.password || undefined,
      };
      const mProfile: MockProfile = { ...(getMockProfile(account.id) ?? mockProfileFor(account.id)), consent_at: new Date().toISOString(), consent_version: "1.0-draft" };

      setMockState(mUser, mProfile);
      setUser(mUser);
      setProfile(mProfile);
      setProfileStatus(mProfile ? "loaded" : "missing");
      setAuthState("authenticated");

      return { success: true };
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return {
        success: false,
        errorKey: "genericError",
        errorDetails: mapSupabaseError({ status: 500, message: "Supabase client not configured" }),
      };
    }

    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token: cleanToken,
      type: "email",
    });

    if (error) {
      const details = mapSupabaseError(error, envInfo.truncatedReason);
      return { success: false, errorKey: details.errorKey, errorDetails: details };
    }

    if (data.session?.user) {
      const newUser = toAuthUser(data.session.user);
      setUser(newUser);

      await supabase
        .from("profiles")
        .update({
          consent_at: new Date().toISOString(),
          consent_version: "1.0-draft",
        })
        .eq("id", newUser.id);

      await loadProfile(newUser.id);
      setAuthState("authenticated");
    }

    return { success: true };
  };

  const signOut = async () => {
    const oldSpaceId = AppStorage.getActiveSpaceId();
    await AppStorage.flushSpace(oldSpaceId);

    authTabChannel.broadcast("AUTH_SIGNED_OUT");
    observeSession(null);

    if (mockMode) {
      setMockState(null, null);
      setUser(null);
      setProfile(null);
      setAuthState("guest");
      AppStorage.setUserId(null);
      spaceTabChannel.notifyLocal(oldSpaceId, GUEST_SPACE_ID);
      spaceTabChannel.broadcastSpaceChange(oldSpaceId, GUEST_SPACE_ID);
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      // owner decision 2026-11-23: «Выйти» ends THIS device's session only; other devices stay signed in
      await supabase.auth.signOut({ scope: "local" });
    }
    setUser(null);
    setProfile(null);
    setAuthState("guest");
    AppStorage.setUserId(null);
    spaceTabChannel.notifyLocal(oldSpaceId, GUEST_SPACE_ID);
    spaceTabChannel.broadcastSpaceChange(oldSpaceId, GUEST_SPACE_ID);
  };

  const fetchConfirmedEmail = async (): Promise<string | null> => {
    if (mockMode) {
      const account = user ? getMockAccounts()[user.email.toLowerCase()] : undefined;
      return account?.confirmed ? account.email : null;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return null;
    // getUser asks the Auth server (not the session copy in this browser)
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.email || !data.user.email_confirmed_at) return null;
    return data.user.email;
  };

  const fetchEmailStatus = async (): Promise<{ confirmedAt: string | null } | null> => {
    if (mockMode) {
      // e2e mock only: its accounts live on the device
      const account = user ? getMockAccounts()[user.email.toLowerCase()] : undefined;
      return account ? { confirmedAt: account.confirmed ? account.created_at ?? null : null } : null;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return { confirmedAt: data.user.email_confirmed_at ?? null };
  };

  const setPassword = async (newPassword: string, currentPassword?: string, captchaToken?: string | null): Promise<SetPasswordResult> => {
    const problem = passwordProblem(newPassword);
    if (problem) {
      return { success: false, errorKey: problem, errorDetails: mapSupabaseError({ status: 400, message: `Password rule: ${problem}` }) };
    }
    if (!user) {
      return { success: false, errorKey: "generic", errorDetails: mapSupabaseError({ status: 401, message: "Not signed in" }) };
    }
    const changing = currentPassword !== undefined;

    if (mockMode) {
      const { user: mUser, profile: mProfile } = getMockState();
      if (!mUser) return { success: false, errorKey: "generic" };
      if (changing && currentPassword !== mUser.mockPassword) {
        return { success: false, errorKey: "wrongCurrent", errorDetails: mapSupabaseError({ status: 400, message: "Invalid login credentials" }) };
      }
      if (mUser.mockPassword === newPassword) {
        return { success: false, errorKey: "samePassword", errorDetails: mapSupabaseError({ status: 422, message: "same_password" }) };
      }
      const next: MockUser = { ...mUser, hasPassword: true, mockPassword: newPassword };
      setMockState(next, mProfile);
      setUser({ id: next.id, email: next.email, created_at: next.created_at, hasPassword: true });
      return { success: true };
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return { success: false, errorKey: "generic", errorDetails: mapSupabaseError({ status: 500, message: "Supabase client not configured" }) };
    }

    // Changing: check the current password on a throwaway client, so the app's own session is never replaced
    if (changing) {
      const check = createSupabaseCheckClient();
      if (!check) return { success: false, errorKey: "generic" };
      const { error } = await check.auth.signInWithPassword({ email: user.email, password: currentPassword, options: captchaOption(captchaToken) });
      if (error) {
        const details = mapSupabaseError(error, envInfo.truncatedReason);
        const key = details.errorKey === "rateLimitExceeded" ? "tooManyAttempts" : details.errorKey === "networkError" ? "network"
          : details.errorKey === "captchaFailed" ? "captchaFailed" : "wrongCurrent";
        return { success: false, errorKey: key, errorDetails: details };
      }
      await check.auth.signOut({ scope: "local" }).catch(() => {});
    }

    const { data, error } = await supabase.auth.updateUser({ password: newPassword, data: { has_password: true } });
    if (error) {
      return { success: false, errorKey: passwordUpdateErrorKey(error), errorDetails: mapSupabaseError(error, envInfo.truncatedReason) };
    }
    if (data.user) setUser(toAuthUser(data.user));
    return { success: true };
  };

  const checkNicknameAvailable = async (nickname: string): Promise<boolean> => {
    if (!nickname || nickname.trim().length < 3 || nickname.trim().length > 24) return false;
    if (mockMode) {
      return mockIsNicknameAvailable(nickname);
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return true;
    }

    try {
      const { data, error } = await supabase.rpc("is_nickname_available", { nick: nickname.trim() });
      if (error) return true;
      return Boolean(data);
    } catch {
      return true;
    }
  };

  const suggestAvailableNickname = async (baseNick: string): Promise<string> => {
    let cleanBase = baseNick.trim().replace(/[^A-Za-z0-9_.-]/g, "");
    if (!cleanBase || cleanBase.length < 3) cleanBase = "Trader";

    const available = await checkNicknameAvailable(cleanBase);
    if (available) return cleanBase;

    for (let attempt = 1; attempt <= 3; attempt++) {
      const suffix = Math.floor(100 + Math.random() * 900);
      const candidate = `${cleanBase.slice(0, 20)}_${suffix}`;
      const isAvail = await checkNicknameAvailable(candidate);
      if (isAvail) return candidate;
    }

    return `${cleanBase.slice(0, 20)}_${Math.floor(100 + Math.random() * 900)}`;
  };

  const saveNickname = async (nickname: string) => {
    const clean = nickname.trim();
    if (!clean || clean.length < 3 || clean.length > 24) {
      return { success: false, errorKey: "errorLength" };
    }

    if (mockMode) {
      const res = mockSetNickname(clean);
      if (!res.ok) return { success: false, errorKey: res.reason === "cooldown" ? "nicknameCooldown" : "errorNicknameTaken" };
      const { profile: mProfile } = getMockState();
      setProfile(mProfile);
      return { success: true };
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase || !user) {
      return { success: false, errorKey: "genericError" };
    }

    const isAvailable = await checkNicknameAvailable(clean);
    if (!isAvailable) {
      return { success: false, errorKey: "errorNicknameTaken" };
    }

    const { data: updated, error } = await supabase
      .from("profiles")
      .update({ nickname: clean })
      .eq("id", user.id)
      .select("id");

    if (error) {
      return { success: false, errorKey: nicknameErrorKey(error.code, error.message) };
    }
    // No profile row on the server: the nickname was not stored anywhere.
    if (!updated || updated.length === 0) {
      return { success: false, errorKey: "profileMissing" };
    }

    await loadProfile(user.id);
    return { success: true };
  };

  const saveAgeGroup = async (group: string): Promise<AgeGroupSaveResult> => {
    if (!isAgeGroup(group)) return { success: false, errorKey: "genericError" };
    if (mockMode) {
      if (!mockSetAgeGroup(group)) return { success: false, errorKey: "genericError" };
      const { profile: mProfile } = getMockState();
      setProfile(mProfile);
      return { success: true, server: mProfile };
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !user) return { success: false, errorKey: "genericError" };
    const { error } = await supabase.rpc("set_age_group", { new_group: group });
    // read back either way: after a refusal the server's group (perhaps chosen on another device) is the one to show
    const server = await loadProfile(user.id);
    return error ? { success: false, errorKey: ageGroupErrorKey(error.message), server } : { success: true, server };
  };

  const refreshProfile = async () => {
    if (user) {
      await loadProfile(user.id);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authState,
        loadingTimedOut,
        user,
        profile,
        profileStatus,
        profileError,
        activeSpaceId,
        isSpaceReady: authState !== "loading" && readySpaceId === activeSpaceId,
        isLoading: authState === "loading",
        isGuest: authState === "guest",
        isConfigured: envInfo.isConfigured || mockMode,
        isPublicVisitor: authState === "guest" && (envInfo.isConfigured || mockMode) && !guestDismissed,
        sessionEconomy,
        authGeneration,
        guestDismissed,
        setGuestDismissed,
        lateSignInNotice,
        dismissLateSignInNotice,
        explicitGuestChosen,
        chooseGuestExplicitly,
        lastRouteReason,
        reportRouteReason: setLastRouteReason,
        signInWithPassword,
        signUpWithPassword,
        resendSignupCode,
        requestPasswordReset,
        completePasswordReset,
        verifyOtp,
        signOut,
        setPassword,
        fetchConfirmedEmail,
        fetchEmailStatus,
        checkNicknameAvailable,
        saveNickname,
        saveAgeGroup,
        refreshProfile,
        suggestAvailableNickname,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/** The auth context, or null outside an AuthProvider (the game provider is also used alone, e.g. in tests). */
export function useOptionalAuth() {
  return useContext(AuthContext) ?? null;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
