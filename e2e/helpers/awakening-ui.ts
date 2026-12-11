import type { Page } from "@playwright/test";

/** Isolated registration draft; no real account, token, cloud write or production data. */
export async function seedAwakeningUI(page: Page, lang: "ru" | "en", step = 1, subStep = 0, emptyRequired = false) {
  await page.addInitScript(({ lang, step, subStep, emptyRequired }) => {
    if (sessionStorage.getItem("ui02-seeded")) return;
    sessionStorage.setItem("ui02-seeded", "1");
    localStorage.clear();
    localStorage.setItem("ayra_lang", lang);
    localStorage.setItem("ayra_guest_dismissed", "1");
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "UntouchedGuest", onboarding: { status: "legacy" }, coins: 31 }));
    const now = Date.now();
    const answers = emptyRequired ? {} : { nickname: "UI_Tester", language: lang, timezone: "UTC", ageRange: "18-24", experience: "1_2_years", markets: ["forex"], mainProblem: "discipline" };
    localStorage.setItem("ayra_registration_draft", JSON.stringify({
      v: 1, id: "ui02-synthetic-draft", email: "ui02@example.test", createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 7 * 86400000).toISOString(), name: emptyRequired ? "" : "UI_Tester",
      onboarding: { status: "inProgress", step, subStep, answers }, profile: { timezone: "UTC", minorMode: false },
    }));
  }, { lang, step, subStep, emptyRequired });
}
