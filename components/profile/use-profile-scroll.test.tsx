import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProfileScroll } from "./use-profile-scroll";
import { profileScrollKey } from "@/lib/profile-scroll";

const scope = vi.hoisted(() => ({ owner: "guest", notify: () => {} }));
vi.mock("@/lib/storage", () => ({ AppStorage: { getActiveSpaceId: () => scope.owner } }));
vi.mock("@/lib/auth/space-channel", () => ({ spaceTabChannel: { subscribe: (notify: () => void) => { scope.notify = notify; return () => {}; } } }));
function View({ view = "stats" }) {
  const refs = useProfileScroll(view);
  return <main><div ref={refs.root}><aside ref={refs.stage} /><div ref={refs.content} data-testid="pane"><section /></div></div></main>;
}
beforeEach(() => {
  scope.owner = "guest"; sessionStorage.clear(); history.replaceState({}, "", "/profile?tab=stats");
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("profile scroll restoration integration", () => {
  it("does not save CSS-clamped scroll events into the previous viewport before React handles resize", () => {
    vi.stubGlobal("matchMedia", undefined);
    vi.stubGlobal("innerWidth", 1440);
    const desktopKey = profileScrollKey("guest", "stats", true), mobileKey = profileScrollKey("guest", "stats", false);
    sessionStorage.setItem(desktopKey, "600"); sessionStorage.setItem(mobileKey, "300");
    const view = render(<View />), pane = view.getByTestId("pane"), main = view.container.querySelector("main")!;
    expect(pane.scrollTop).toBe(600);
    // CSS already removed the pane's scrolling, but the media subscription has not run yet.
    vi.stubGlobal("innerWidth", 390); pane.scrollTop = 0; fireEvent.scroll(pane);
    expect(sessionStorage.getItem(desktopKey)).toBe("600");
    act(() => { fireEvent.resize(window); }); expect(main.scrollTop).toBe(300);
    vi.stubGlobal("innerWidth", 1440); main.scrollTop = 0; fireEvent.scroll(main);
    expect(sessionStorage.getItem(mobileKey)).toBe("300");
    act(() => { fireEvent.resize(window); }); expect(pane.scrollTop).toBe(600);
  });
  it("subscribes to resize without matchMedia and restores the matching viewport position", () => {
    vi.stubGlobal("matchMedia", undefined);
    vi.stubGlobal("ResizeObserver", undefined);
    vi.stubGlobal("innerWidth", 390);
    sessionStorage.setItem(profileScrollKey("guest", "stats", false), "200");
    sessionStorage.setItem(profileScrollKey("guest", "stats", true), "600");
    const view = render(<View />);
    expect(view.container.querySelector("main")!.scrollTop).toBe(200);
    expect(view.getByTestId("pane").scrollTop).toBe(0);
    act(() => { vi.stubGlobal("innerWidth", 1440); fireEvent.resize(window); });
    expect(view.getByTestId("pane").scrollTop).toBe(600);
    act(() => { vi.stubGlobal("innerWidth", 390); fireEvent.resize(window); });
    expect(view.container.querySelector("main")!.scrollTop).toBe(200);
    const remove = vi.spyOn(window, "removeEventListener");
    view.unmount();
    expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
  });
  it("restores a tab and reloads its updated position without writing profile data", () => {
    const key = profileScrollKey("guest", "stats", true);
    sessionStorage.setItem(key, "600");
    const first = render(<View />), pane = first.getByTestId("pane");
    expect(pane.scrollTop).toBe(600);
    pane.scrollTop = 710; fireEvent.scroll(pane);
    expect(sessionStorage.getItem(key)).toBe("710");
    first.unmount();
    expect(render(<View />).getByTestId("pane").scrollTop).toBe(710);
  });
  it("keeps Guest → A → B → Guest scroll positions separate", () => {
    const view = render(<View />), pane = view.getByTestId("pane");
    pane.scrollTop = 600; fireEvent.scroll(pane);
    for (const owner of ["account:A", "account:B"]) {
      act(() => { scope.owner = owner; scope.notify(); });
      expect(pane.scrollTop).toBe(0);
      pane.scrollTop = owner === "account:A" ? 100 : 200; fireEvent.scroll(pane);
    }
    act(() => { scope.owner = "guest"; scope.notify(); });
    expect(pane.scrollTop).toBe(600);
    expect(sessionStorage.getItem(profileScrollKey("account:A", "stats", true))).toBe("100");
    expect(sessionStorage.getItem(profileScrollKey("account:B", "stats", true))).toBe("200");
  });
  it("ignores late scroll events from a page whose URL or owner already changed", () => {
    const view = render(<View />), pane = view.getByTestId("pane");
    history.replaceState({}, "", "/profile?tab=coins");
    pane.scrollTop = 300; fireEvent.scroll(pane);
    expect(sessionStorage.getItem(profileScrollKey("guest", "stats", true))).toBeNull();
  });
  it("still allows native scrolling when browser storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const pane = render(<View />).getByTestId("pane");
    pane.scrollTop = 300;
    expect(() => fireEvent.scroll(pane)).not.toThrow();
    expect(pane.scrollTop).toBe(300);
  });
});
