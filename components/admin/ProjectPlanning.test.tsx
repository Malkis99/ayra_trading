import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DeploymentPanel, ProjectPlanPanel } from "./ProjectPlanning";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { deploymentSystems, migrationPlan } from "@/lib/admin/deployment-plan";
import { readProjectPlan } from "@/lib/admin/project-plan";
vi.mock("@/lib/context", () => ({ useApp: () => ({ dict: ru, lang: "ru" }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const readiness = { snapshotDate: "2027-01-01", checkedAt: "2027-01-01T12:00:00Z", environment: "preview", liveConfigured: true, migrations: migrationPlan.map(item => ({ ...item, live: "unchecked" })), systems: deploymentSystems({}) };
const reply = (value: object) => ({ ok: true, json: async () => value });

describe("admin planning panels", () => {
  it("shows migration dependencies and filters deferred or previously applied groups separately", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(readiness))); render(<DeploymentPanel allowed refresh={0} />);
    expect(await screen.findByText("0036 · Подтверждённые права подписок")).toBeTruthy();
    expect(screen.getByText("0031–0033 · Запись и bootstrap синхронизации")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(ru.adminPlanning.group), { target: { value: "baseline" } });
    expect(screen.queryByText("0036 · Подтверждённые права подписок")).toBeNull();
    expect(screen.getByText("0035 · Записи помощника")).toBeTruthy();
    expect(screen.getByText("Коммерческие платежи")).toBeTruthy();
  });
  it("shows product and corporate plans separately with actual snapshot date", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(readProjectPlan()))); render(<ProjectPlanPanel allowed refresh={0} />);
    expect(await screen.findByText("Основа подписок и каталог прав доступа")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(ru.adminPlanning.group), { target: { value: "universe" } });
    expect(screen.queryByText("Основа подписок и каталог прав доступа")).toBeNull();
    expect(screen.getByText("Постоянный инвентарь и гардероб")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `${ru.adminPlanning.corporate} (41)` }));
    expect(screen.getByText(/Снимок корпоративного плана от 2026-12-29/)).toBeTruthy();
    expect(screen.getByText(/^T-0001 ·/)).toBeTruthy();
  });
});
