import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { defaultSettings } from "@/lib/notifications/types";

const mock = vi.hoisted(() => ({
  settings: vi.fn(),
  save: vi.fn(),
  auth: { user: { id: "a" } as { id: string } | null },
}));
vi.mock("@/lib/context", () => ({
  useApp: () => ({ dict: ru, lang: "ru" }),
  useOptionalApp: () => ({ dict: ru, lang: "ru" }),
}));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => ({ user: mock.auth.user, profile: { timezone: "UTC" } }) }));
vi.mock("@/lib/notifications/repository", async (original) => {
  const actual = await original<typeof import("@/lib/notifications/repository")>();
  return { ...actual, notificationRepository: mock };
});

import { NotificationSettings } from "@/components/settings/NotificationSettings";

/** jsdom's Event.returnValue converts the assigned string to a boolean, so we
 * intercept the assignment to check that the handler sets returnValue = "". */
function dispatchBeforeUnload() {
  const ev = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
  let assigned: unknown;
  Object.defineProperty(ev, "returnValue", {
    configurable: true,
    get: () => assigned,
    set: (v) => {
      assigned = v;
    },
  });
  window.dispatchEvent(ev);
  return { ev, assigned: () => assigned };
}

beforeEach(() => {
  vi.clearAllMocks();
  mock.auth.user = { id: "a" };
  mock.settings.mockResolvedValue({ settings: defaultSettings(), preferences: [] });
  mock.save.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("NotificationSettings beforeunload", () => {
  it("does not fire beforeunload without changes", async () => {
    render(<NotificationSettings />);
    await waitFor(() => expect(screen.queryByText(ru.notifications.loading)).toBeNull());
    expect(dispatchBeforeUnload().ev.defaultPrevented).toBe(false);
  });

  it("does not attach beforeunload for a guest", () => {
    mock.auth.user = null;
    render(<NotificationSettings />);
    expect(screen.getByTestId("notifications-guest")).toBeTruthy();
    expect(mock.settings).not.toHaveBeenCalled();
    expect(dispatchBeforeUnload().ev.defaultPrevented).toBe(false);
  });

  it("fires beforeunload after a toggle is changed (dirty=true)", async () => {
    render(<NotificationSettings />);
    await waitFor(() => expect(screen.queryByText(ru.notifications.loading)).toBeNull());
    fireEvent.click(screen.getByRole("switch", { name: /^Все уведомления/ }));
    const { ev, assigned } = dispatchBeforeUnload();
    expect(ev.defaultPrevented).toBe(true);
    expect(assigned()).toBe("");
  });

  it("does not block beforeunload while saving is in progress", async () => {
    let finish!: (value?: unknown) => void;
    mock.save.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<NotificationSettings />);
    await waitFor(() => expect(screen.queryByText(ru.notifications.loading)).toBeNull());
    fireEvent.click(screen.getByRole("switch", { name: /^Все уведомления/ }));
    fireEvent.click(screen.getByRole("button", { name: ru.notifications.save }));
    // saving === true: protection must be off while the request is pending
    expect(dispatchBeforeUnload().ev.defaultPrevented).toBe(false);
    await act(async () => { finish(); });
    await waitFor(() => expect(screen.getByText(ru.notifications.saved)).toBeTruthy());
    // after successful save: dirty=false, listener removed
    expect(dispatchBeforeUnload().ev.defaultPrevented).toBe(false);
    expect(mock.save).toHaveBeenCalled();
  });

  it("removes protection after a successful save", async () => {
    render(<NotificationSettings />);
    await waitFor(() => expect(screen.queryByText(ru.notifications.loading)).toBeNull());
    fireEvent.click(screen.getByRole("switch", { name: /^Все уведомления/ }));
    expect(dispatchBeforeUnload().ev.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: ru.notifications.save }));
    await waitFor(() => expect(screen.getByText(ru.notifications.saved)).toBeTruthy());
    expect(dispatchBeforeUnload().ev.defaultPrevented).toBe(false);
  });

  it("keeps protection after a failed save (dirty stays true)", async () => {
    mock.save.mockRejectedValue(new Error("offline"));
    render(<NotificationSettings />);
    await waitFor(() => expect(screen.queryByText(ru.notifications.loading)).toBeNull());
    fireEvent.click(screen.getByRole("switch", { name: /^Все уведомления/ }));
    fireEvent.click(screen.getByRole("button", { name: ru.notifications.save }));
    await screen.findByText(ru.notifications.unsaved);
    expect(dispatchBeforeUnload().ev.defaultPrevented).toBe(true);
  });
});
