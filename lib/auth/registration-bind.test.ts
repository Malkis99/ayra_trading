import { describe, expect, it } from "vitest";
import { INITIAL_GAME_STATE, type GameState } from "@/lib/game";
import { decideDraftBind } from "./registration-bind";
import { createDraft, type RegistrationDraft } from "./registration-draft";

const finished = (email = "alex@example.com"): RegistrationDraft => {
  const d = createDraft(email);
  return {
    ...d,
    name: "AlexTrader",
    onboarding: { ...d.onboarding, status: "done", step: 5, subStep: 0, answers: { nickname: "AlexTrader", ageRange: "18-24", tradingStyle: "day" } },
    profile: { ...d.profile, minorMode: false, timezone: "Europe/Moscow" },
  };
};
const base = { profile: null, accountState: null, initialState: INITIAL_GAME_STATE };

describe("AUTH-PR2 binding the registration draft to the signed-in account", () => {
  it("only on the e-mail the Auth server confirmed: unknown or unconfirmed → nothing applied, the draft kept", () => {
    expect(decideDraftBind({ ...base, draft: finished(), confirmedEmail: null })).toEqual({ action: "keep", reason: "unconfirmed" });
  });

  it("another account (another person signed in on this device) → nothing applied, the draft kept for its owner", () => {
    expect(decideDraftBind({ ...base, draft: finished(), confirmedEmail: "someone@else.com" })).toEqual({ action: "keep", reason: "other_account" });
  });

  it("the same e-mail (any case) and a new account → the answers become the account's onboarding", () => {
    const out = decideDraftBind({ ...base, draft: finished(), confirmedEmail: "Alex@Example.com" });
    expect(out.action).toBe("apply");
    if (out.action !== "apply") return;
    expect(out.state.onboarding.status).toBe("done");
    expect(out.state.onboarding.answers.nickname).toBe("AlexTrader");
    expect(out.state.name).toBe("AlexTrader");
    expect(out.state.profile.timezone).toBe("Europe/Moscow");
    // nothing else of a game is invented: level, coins, journal-free state stay the initial ones
    expect(out.state.level).toBe(INITIAL_GAME_STATE.level);
    expect(out.state.coins).toBe(INITIAL_GAME_STATE.coins);
  });

  it("applying again (a retry after a failure) gives the same state — nothing is duplicated", () => {
    const draft = finished();
    const first = decideDraftBind({ ...base, draft, confirmedEmail: draft.email });
    if (first.action !== "apply") throw new Error("expected apply");
    // the account copy now holds the answers: a second run sees an account with its own onboarding and drops the draft
    expect(decideDraftBind({ ...base, draft, confirmedEmail: draft.email, accountState: first.state })).toEqual({ action: "drop", reason: "account_not_new" });
    // an unfinished draft applied twice on an untouched account: equal states
    const partial = createDraft("alex@example.com");
    const a = decideDraftBind({ ...base, draft: partial, confirmedEmail: partial.email });
    const b = decideDraftBind({ ...base, draft: partial, confirmedEmail: partial.email });
    expect(a).toEqual(b);
  });

  it("an existing profile is never overwritten: a nickname in the cloud, a finished or started onboarding → the draft dropped", () => {
    const draft = finished();
    const withAnswers: GameState = { ...INITIAL_GAME_STATE, onboarding: { ...INITIAL_GAME_STATE.onboarding, status: "inProgress", answers: { nickname: "OwnNick" } } };
    const done: GameState = { ...INITIAL_GAME_STATE, onboarding: { ...INITIAL_GAME_STATE.onboarding, status: "done" } };
    for (const input of [
      { profile: { nickname: "CloudNick" } },
      { accountState: done },
      { accountState: withAnswers },
    ]) {
      expect(decideDraftBind({ ...base, ...input, draft, confirmedEmail: draft.email })).toEqual({ action: "drop", reason: "account_not_new" });
    }
  });

  it("keeps the account's own state around the onboarding (its journal-free fields are not reset)", () => {
    const draft = finished();
    const account: GameState = { ...INITIAL_GAME_STATE, aiConsent: true };
    const out = decideDraftBind({ ...base, draft, confirmedEmail: draft.email, accountState: account });
    expect(out.action === "apply" && out.state.aiConsent).toBe(true);
  });
});
