/**
 * Identity F1 (migration 0026): the age group of a signed-in account lives on the server (`profiles.age_group`, and
 * `profiles.minor_mode` derived from it) and changes only through `set_age_group`. The device keeps a copy for the
 * interface (`GameState.profile.minorMode`, the onboarding answer `ageRange`); for a signed-in account the server wins.
 * Guests keep the device copy only.
 */

export const AGE_GROUPS = ["16-17", "18-24", "25-34", "35+"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export const isAgeGroup = (v: unknown): v is AgeGroup => typeof v === "string" && (AGE_GROUPS as readonly string[]).includes(v);

/**
 * Server error of set_age_group -> dictionary key (the 24-hour rule has its own text). Also the 0001 function's words,
 * which answer again if 0026 is rolled back while this app version runs.
 */
export function ageGroupErrorKey(message: string | null | undefined): "ageGroupCooldown" | "genericError" {
  return /age_group_cooldown|cooldown in effect/i.test(message ?? "") ? "ageGroupCooldown" : "genericError";
}

/**
 * Onboarding offers only the 16–17 answers when the chosen answer, the device or the server says 16–17. A signed-in
 * person whose server group is 16–17 keeps that set while picking another group: the change is not made until the
 * server accepts it (24 hours), so it must not unlock anything before.
 */
export const minorOptionsOnly = (answer: unknown, deviceMinor: boolean, serverMinor: boolean): boolean =>
  answer === "16-17" || deviceMinor || serverMinor;

export type AgeSyncAction =
  | { kind: "none" }
  /** the server has a group: the device takes it (another device, a refused change, a change made elsewhere) */
  | { kind: "pull"; ageGroup: AgeGroup; minorMode: boolean }
  /** the server has none yet (accounts from before 0026, or a lost request): the device's answer is the first choice */
  | { kind: "push"; ageGroup: AgeGroup };

export function decideAgeSync(
  server: { age_group: string | null; minor_mode: boolean },
  device: { answer: unknown; minorMode: boolean; onboardingDone: boolean },
): AgeSyncAction {
  if (isAgeGroup(server.age_group)) {
    return device.answer === server.age_group && device.minorMode === server.minor_mode
      ? { kind: "none" }
      : { kind: "pull", ageGroup: server.age_group, minorMode: server.minor_mode };
  }
  if (!device.onboardingDone) return { kind: "none" };
  if (isAgeGroup(device.answer)) return { kind: "push", ageGroup: device.answer };
  // 16–17 shown on this device without a stored answer: the stricter group, never a guess of adulthood
  return device.minorMode ? { kind: "push", ageGroup: "16-17" } : { kind: "none" };
}
