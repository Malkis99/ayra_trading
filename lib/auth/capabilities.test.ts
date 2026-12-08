import { describe, expect, it } from "vitest";
import { CLOSED_CAPABILITIES, readAuthCapabilities } from "./capabilities";
import { GET } from "@/app/api/auth/capabilities/route";

describe("AUTH-PR1 auth capabilities (server)", () => {
  it("auth letters are offered only when the owner set AYRA_AUTH_EMAIL=on (or in an e2e build)", () => {
    expect(readAuthCapabilities({}).email).toBe(false);
    expect(readAuthCapabilities({ AYRA_AUTH_EMAIL: "true" }).email).toBe(false);
    expect(readAuthCapabilities({ AYRA_AUTH_EMAIL: "on" }).email).toBe(true);
    expect(readAuthCapabilities({ AYRA_E2E_AUTH_MOCK: "1" }).email).toBe(true);
    expect(readAuthCapabilities({ NEXT_PUBLIC_AYRA_E2E_EMAIL_OPEN: "1" }).email).toBe(true);
  });

  it("serves only a well-formed public site key; nothing else", () => {
    expect(readAuthCapabilities({ AYRA_TURNSTILE_SITE_KEY: "0x4AAAAAAABkMYinukE8nzY" }).captchaSiteKey).toBe("0x4AAAAAAABkMYinukE8nzY");
    expect(readAuthCapabilities({ AYRA_TURNSTILE_SITE_KEY: "1x00000000000000000000AA" }).captchaSiteKey).toBe("1x00000000000000000000AA");
    expect(readAuthCapabilities({ AYRA_TURNSTILE_SITE_KEY: "<script>" }).captchaSiteKey).toBeNull();
    expect(readAuthCapabilities({ AYRA_TURNSTILE_SITE_KEY: "" }).captchaSiteKey).toBeNull();
    // the secret's name is never read
    expect(readAuthCapabilities({ AYRA_TURNSTILE_SECRET_KEY: "0x4AAAAAAABkMYinukE8nzYsecretsecret" }).captchaSiteKey).toBeNull();
  });

  it("the browser assumes nothing until the server answered", () => {
    expect(CLOSED_CAPABILITIES).toEqual({ email: false, captchaSiteKey: null });
  });

  it("the route answers the server's view, uncached", async () => {
    const res = GET();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(await res.json()).sort()).toEqual(["captchaSiteKey", "email"]);
  });
});
