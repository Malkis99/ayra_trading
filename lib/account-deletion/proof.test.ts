import { describe, expect, it } from "vitest";
import { deletionProof } from "./proof";

describe("F2-B the deletion's proof", () => {
  it("a password: asked for it; the e-mail code is offered only where letters can be sent", () => {
    expect(deletionProof(true, true)).toEqual({ initial: "password", canSwitch: true });
    expect(deletionProof(true, false)).toEqual({ initial: "password", canSwitch: false });
  });

  it("no password: the e-mail code where letters go out; otherwise a password is set first (never a code that cannot arrive)", () => {
    expect(deletionProof(false, true)).toEqual({ initial: "code", canSwitch: false });
    expect(deletionProof(false, false)).toEqual({ initial: "set_password", canSwitch: false });
  });
});
