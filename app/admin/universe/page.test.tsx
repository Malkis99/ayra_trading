import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import UniverseAdminPage from "./page";
import { ru } from "@/lib/i18n/dictionaries/ru";
import seed from "@/content/universe/catalog.json";
const auth = vi.hoisted(() => ({ user: { id: "verified-owner", isOwner: true }, authState: "authenticated", isSpaceReady: true }));
vi.mock("@/lib/admin/use-access", () => ({ useAdminAccess: () => ({ allowed: auth.user.isOwner, loading: false, userId: auth.user.id }) }));
vi.mock("@/lib/context", () => ({ useApp: () => ({ dict: ru, lang: "ru" }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); auth.user.isOwner = true; });
const row = { entry: seed.entries[0], currentRevision: null, currentActive: null };
function response(value: object) { return { ok: true, json: async () => value }; }

describe("Universe owner content editor", () => {
  it("does not expose the editor or request catalog data for a non-owner", () => {
    auth.user.isOwner = false; const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher); render(<UniverseAdminPage />);
    expect(screen.getByText(ru.universeAdmin.forbidden)).toBeTruthy(); expect(fetcher).not.toHaveBeenCalled();
  });
  it("creates an editable bilingual palette as a draft without publication", async () => {
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => options?.method === "POST" ? response({ changed: 1 }) : response({ rows: [], hasMore: false }));
    vi.stubGlobal("fetch", fetcher); render(<UniverseAdminPage />);
    await screen.findByText(ru.universeAdmin.newEntry);
    fireEvent.change(screen.getByLabelText(ru.universeAdmin.id), { target: { value: "new_violet" } });
    fireEvent.change(screen.getByLabelText(ru.universeAdmin.nameRu), { target: { value: "Новый образ" } });
    fireEvent.change(screen.getByLabelText(ru.universeAdmin.nameEn), { target: { value: "New look" } });
    fireEvent.click(screen.getByRole("button", { name: ru.universeAdmin.saveDraft }));
    await screen.findByText(ru.universeAdmin.saved);
    const post = fetcher.mock.calls.find(([, options]) => options?.method === "POST");
    expect(post).toBeDefined();
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ action: "import", manifest: { schemaVersion: 1, entries: [{ id: "skin.new_violet", revision: 1, feature: "proCosmetics", names: { ru: "Новый образ", en: "New look" } }] } });
  });
  it("requires a separate confirmation to publish a particular revision", async () => {
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => options?.method === "POST" ? response({ changed: 1 }) : response({ rows: [row], hasMore: false }));
    vi.stubGlobal("fetch", fetcher); render(<UniverseAdminPage />);
    fireEvent.click(await screen.findByRole("button", { name: ru.universeAdmin.publish }));
    expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: ru.universeAdmin.confirm }));
    await waitFor(() => expect(fetcher.mock.calls.some(([, options]) => options?.method === "POST")).toBe(true));
    const post = fetcher.mock.calls.find(([, options]) => options?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ action: "publish", id: row.entry.id, revision: 1, expectedRevision: null, expectedActive: null });
  });
});
