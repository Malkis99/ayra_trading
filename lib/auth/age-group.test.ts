import { describe, expect, it } from "vitest";
import { ageGroupErrorKey, decideAgeSync, isAgeGroup, minorOptionsOnly } from "./age-group";

const server = (age_group: string | null, minor_mode = age_group === "16-17") => ({ age_group, minor_mode });
const device = (answer: unknown, minorMode = answer === "16-17", onboardingDone = true) => ({ answer, minorMode, onboardingDone });

describe("age group (Identity F1)", () => {
  it("accepts only the four server groups", () => {
    expect(["16-17", "18-24", "25-34", "35+"].every(isAgeGroup)).toBe(true);
    expect([null, "", "12-15", 18].some(isAgeGroup)).toBe(false);
  });

  it("maps the 24-hour refusal to its own text and everything else to the generic one", () => {
    expect(ageGroupErrorKey("age_group_cooldown")).toBe("ageGroupCooldown");
    // after a rollback of 0026 the 0001 function answers with its own words: still the 24-hour text, not «connection»
    expect(ageGroupErrorKey("Age group change cooldown in effect. Please wait before changing again.")).toBe("ageGroupCooldown");
    expect(ageGroupErrorKey("age_group_invalid")).toBe("genericError");
    expect(ageGroupErrorKey(undefined)).toBe("genericError");
  });

  it("keeps the 16-17 answers while a server 16-17 person picks another group (nothing unlocks before the server agrees)", () => {
    expect(minorOptionsOnly("18-24", false, true)).toBe(true);
    expect(minorOptionsOnly("16-17", false, false)).toBe(true);
    expect(minorOptionsOnly("18-24", true, false)).toBe(true);
    expect(minorOptionsOnly("18-24", false, false)).toBe(false);
  });

  it("does nothing when the device already matches the server", () => {
    expect(decideAgeSync(server("25-34"), device("25-34"))).toEqual({ kind: "none" });
    expect(decideAgeSync(server("16-17"), device("16-17"))).toEqual({ kind: "none" });
  });

  it("takes the server's group on another device or after a refused change (the server wins)", () => {
    // signed in on a new device: nothing local yet
    expect(decideAgeSync(server("16-17"), device(undefined, false))).toEqual({ kind: "pull", ageGroup: "16-17", minorMode: true });
    // the device shows adult, the server still says 16-17 (a change refused for 24 hours): the device goes back to 16-17
    expect(decideAgeSync(server("16-17"), device("25-34"))).toEqual({ kind: "pull", ageGroup: "16-17", minorMode: true });
    // the device shows 16-17, the server says adult: the device follows the server
    expect(decideAgeSync(server("35+"), device("16-17"))).toEqual({ kind: "pull", ageGroup: "35+", minorMode: false });
  });

  it("sends the device's answer as the first choice only after onboarding, for accounts the server has no group for", () => {
    expect(decideAgeSync(server(null), device("18-24"))).toEqual({ kind: "push", ageGroup: "18-24" });
    expect(decideAgeSync(server(null), device("18-24", false, false))).toEqual({ kind: "none" });
    expect(decideAgeSync(server(null), device(undefined, false))).toEqual({ kind: "none" });
    expect(decideAgeSync(server(null), device("bogus", false))).toEqual({ kind: "none" });
  });

  it("never guesses adulthood: 16-17 on the device without an answer goes to the server as 16-17", () => {
    expect(decideAgeSync(server(null), device(undefined, true))).toEqual({ kind: "push", ageGroup: "16-17" });
  });
});
