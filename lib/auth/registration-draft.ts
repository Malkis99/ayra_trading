import { AppStorage } from "@/lib/storage";
import { INITIAL_ONBOARDING_STATE, type OnboardingState } from "@/lib/awakening";
import { DEFAULT_AVATAR_APPEARANCE, validateAvatarAppearance, type AvatarAppearance } from "@/lib/avatar";

/**
 * AUTH 2.0 / AUTH-PR2 — the registration draft: what a person who has just registered (Confirm email ON: no session
 * until the code from the letter) does on this device before the code. It lives in the guest space under its own key,
 * apart from the guest's game, journal and progress, and holds only: a random id, the e-mail as typed (the auth server
 * gets it exactly as at sign-up; compared case-insensitively — NOT a verified
 * identity — lib/auth/registration-bind.ts checks the server's), times, and the onboarding answers. Never a password,
 * a token or a code. It is kept 7 days (owner decision 2026-12-08).
 */
export const REGISTRATION_DRAFT_KEY = "ayra_registration_draft";
export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESEND_WAIT_MS = 60_000;

export interface DraftProfile {
  appearance: AvatarAppearance;
  timezone: string;
  minorMode: boolean;
}

export interface RegistrationDraft {
  v: 1;
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  /** when a code was last asked for (the «send again» timer survives a reload) */
  codeSentAt?: string;
  name: string;
  onboarding: OnboardingState;
  profile: DraftProfile;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** «m***@domain» for the code screen. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  return `${local.slice(0, 1)}***@${domain}`;
}

const browserZone = () =>
  typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" : "UTC";

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Only what a draft may hold: anything else in the stored value (a password, a token, …) is dropped, not read. */
function clean(raw: unknown): RegistrationDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<RegistrationDraft>;
  if (d.v !== 1 || typeof d.id !== "string" || typeof d.email !== "string" || !d.email.includes("@")) return null;
  if (typeof d.createdAt !== "string" || typeof d.expiresAt !== "string" || Number.isNaN(Date.parse(d.expiresAt))) return null;
  const ob = (d.onboarding ?? {}) as Partial<OnboardingState>;
  const answers = ob.answers && typeof ob.answers === "object" ? ob.answers : {};
  const p = (d.profile ?? {}) as Partial<DraftProfile>;
  return {
    v: 1,
    id: d.id,
    email: d.email.trim(),
    createdAt: d.createdAt,
    expiresAt: d.expiresAt,
    codeSentAt: typeof d.codeSentAt === "string" ? d.codeSentAt : undefined,
    name: typeof d.name === "string" ? d.name : "",
    onboarding: {
      status: ob.status === "done" ? "done" : ob.status === "inProgress" ? "inProgress" : "none",
      step: Number.isInteger(ob.step) && ob.step! >= 1 && ob.step! <= 5 ? ob.step! : 1,
      subStep: Number.isInteger(ob.subStep) && ob.subStep! >= 0 ? ob.subStep! : 0,
      answers,
      startedAt: typeof ob.startedAt === "string" ? ob.startedAt : undefined,
      finishedAt: typeof ob.finishedAt === "string" ? ob.finishedAt : undefined,
      rewardClaimed: false,
      program: null,
    },
    profile: {
      appearance: validateAvatarAppearance(p.appearance),
      timezone: typeof p.timezone === "string" && p.timezone ? p.timezone : browserZone(),
      minorMode: p.minorMode === true,
    },
  };
}

/** A fresh draft for this e-mail. `keep` carries the answers over (only «change e-mail» from the code screen). */
export function createDraft(email: string, now = new Date(), keep?: RegistrationDraft | null): RegistrationDraft {
  return {
    v: 1,
    id: newId(),
    email: email.trim(),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + DRAFT_TTL_MS).toISOString(),
    codeSentAt: now.toISOString(),
    name: keep?.name ?? "",
    onboarding: keep?.onboarding ?? { ...INITIAL_ONBOARDING_STATE, answers: { ...INITIAL_ONBOARDING_STATE.answers, timezone: browserZone() } },
    profile: keep?.profile ?? { appearance: { ...DEFAULT_AVATAR_APPEARANCE }, timezone: browserZone(), minorMode: false },
  };
}

export const isExpired = (d: Pick<RegistrationDraft, "expiresAt">, now = Date.now()) => Date.parse(d.expiresAt) <= now;

/**
 * The draft on this device (guest space, whichever space is active), or null. An expired one is removed here, so a
 * stale e-mail and answers never stay longer than 7 days after the last visit that read them.
 */
export function readDraft(now = Date.now()): RegistrationDraft | null {
  try {
    const raw = AppStorage.getItem(REGISTRATION_DRAFT_KEY, null);
    if (!raw) return null;
    const d = clean(JSON.parse(raw));
    if (!d || isExpired(d, now)) {
      removeDraft();
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

/** true when it was written (a full storage or a blocked one gives false: the caller says so). */
export function writeDraft(d: RegistrationDraft): boolean {
  try {
    const value = JSON.stringify(clean(d));
    AppStorage.setItem(REGISTRATION_DRAFT_KEY, value, null);
    return AppStorage.getItem(REGISTRATION_DRAFT_KEY, null) === value;
  } catch {
    return false;
  }
}

/** Changes the stored draft (the same id only: another registration started meanwhile is never overwritten). */
export function updateDraft(id: string, fn: (d: RegistrationDraft) => RegistrationDraft): RegistrationDraft | null {
  const current = readDraft();
  if (!current || current.id !== id) return null;
  const next = fn(current);
  return writeDraft(next) ? next : null;
}

/** Removes the draft and nothing else (the guest's game, journal and settings stay). */
export function removeDraft(): void {
  try {
    AppStorage.removeItem(REGISTRATION_DRAFT_KEY, null);
  } catch {
    // ignore
  }
}

/** Seconds left before «send again» (60 s after the last code was asked for). */
export function resendWaitLeft(d: Pick<RegistrationDraft, "codeSentAt">, now = Date.now()): number {
  if (!d.codeSentAt) return 0;
  const left = Date.parse(d.codeSentAt) + RESEND_WAIT_MS - now;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}
