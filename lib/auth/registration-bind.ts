import type { GameState } from "@/lib/game";
import { hasCloudNickname } from "./routing";
import { normalizeEmail, type RegistrationDraft } from "./registration-draft";

/**
 * AUTH-PR2: may this device's registration draft become the signed-in account's onboarding? Decided after sign-in
 * (/auth/continue), on the e-mail the AUTH SERVER confirmed for this session — never on the e-mail typed into the draft.
 *
 * - `apply`  — the same e-mail, a new account (no nickname in the cloud, no onboarding of its own): the answers go to
 *              the account's space; the draft is removed after they were written.
 * - `drop`   — the same e-mail, but the account already has its own profile or answers: nothing is overwritten; the
 *              draft is theirs and obsolete, so it is removed.
 * - `keep`   — another account, or the server's e-mail is unknown or not confirmed: nothing is applied and the draft
 *              stays for its owner (signing out brings it back).
 * Applying twice gives the same state (the answers are set, not added), so a retry after a failure duplicates nothing.
 */
export type BindDecision =
  | { action: "apply"; state: GameState }
  | { action: "drop"; reason: "account_not_new" }
  | { action: "keep"; reason: "other_account" | "unconfirmed" };

export interface BindInput {
  draft: RegistrationDraft;
  /** the session's e-mail as the Auth server answered it, only when that server says it is confirmed */
  confirmedEmail: string | null;
  profile: { nickname: string | null } | null;
  /** the account's own game state on this device (its space), or null when it has none yet */
  accountState: GameState | null;
  /** the state to apply onto when the account has none yet */
  initialState: GameState;
}

const hasOwnAnswers = (s: GameState | null) => {
  const a = s?.onboarding?.answers;
  return Boolean(a && typeof a.nickname === "string" && a.nickname.trim());
};

export function decideDraftBind({ draft, confirmedEmail, profile, accountState, initialState }: BindInput): BindDecision {
  if (!confirmedEmail) return { action: "keep", reason: "unconfirmed" };
  if (normalizeEmail(confirmedEmail) !== normalizeEmail(draft.email)) return { action: "keep", reason: "other_account" };

  const status = accountState?.onboarding?.status;
  if (hasCloudNickname(profile) || status === "done" || status === "legacy" || hasOwnAnswers(accountState)) {
    return { action: "drop", reason: "account_not_new" };
  }

  const base = accountState ?? initialState;
  return {
    action: "apply",
    state: {
      ...base,
      name: draft.name || base.name,
      profile: { ...base.profile, ...draft.profile },
      onboarding: {
        ...base.onboarding,
        status: draft.onboarding.status,
        step: draft.onboarding.step,
        subStep: draft.onboarding.subStep,
        answers: { ...draft.onboarding.answers },
        startedAt: draft.onboarding.startedAt,
        finishedAt: draft.onboarding.finishedAt,
      },
    },
  };
}
