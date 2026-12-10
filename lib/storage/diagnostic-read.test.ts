import { beforeEach, describe, expect, it, vi } from "vitest";
import { readDiagnosticSource } from "./diagnostic-read";
const a = "00000000-0000-4000-8000-000000000001";
const b = "00000000-0000-4000-8000-000000000002";
describe("read-only diagnostic storage", () => {
  beforeEach(() => localStorage.clear());
  it("reads only the verified account prefix; never Guest or another account", () => {
    localStorage.setItem("ayra_demo_v1", '{"coins":99}');
    localStorage.setItem(`ayra:${b}:ayra_demo_v1`, '{"coins":98}');
    expect(readDiagnosticSource(a, "ayra_demo_v1")).toEqual({ kind: "missing" });
    localStorage.setItem(`ayra:${a}:ayra_demo_v1`, '{"coins":0}');
    const write = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    expect(readDiagnosticSource(a, "ayra_demo_v1")).toEqual({ kind: "present", value: { coins: 0 } });
    expect(readDiagnosticSource("guest", "ayra_demo_v1")).toEqual({ kind: "unavailable" });
    expect(write).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled();
    write.mockRestore(); remove.mockRestore();
  });
  it("distinguishes corruption, missing and denied access without fallback writes", () => {
    localStorage.setItem(`ayra:${a}:ayra_demo_v1`, "{");
    expect(readDiagnosticSource(a, "ayra_demo_v1")).toEqual({ kind: "error" });
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("private error"); });
    expect(readDiagnosticSource(a, "ayra_demo_v1")).toEqual({ kind: "unavailable" });
    read.mockRestore();
  });
});
