import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import PlansPage from "./page";

const COLORS: Record<"Free" | "Pro" | "Elite", string> = {
  Free: "rgb(160, 158, 178)",
  Pro: "rgb(163, 138, 209)",
  Elite: "rgb(214, 169, 74)",
};

const state = vi.hoisted(() => ({
  plan: "Free" as "Free" | "Pro" | "Elite",
  toast: vi.fn(),
  setPlan: vi.fn(),
}));

vi.mock("@/lib/context", () => ({
  useApp: () => ({ dict: ru, showToast: state.toast }),
}));
vi.mock("@/lib/game-context", () => ({
  useGame: () => ({ gameState: { plan: state.plan }, setPlan: state.setPlan }),
}));

afterEach(cleanup);

const renderPage = () => {
  const result = render(<PlansPage />);
  const cards = Array.from(result.container.querySelectorAll(".card")) as HTMLElement[];
  return { ...result, cards };
};

describe("Plans page T-0253", () => {
  beforeEach(() => {
    state.plan = "Free";
    state.toast.mockClear();
    state.setPlan.mockClear();
  });

  it("toast uses the localized plan name, not the plan id", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.plans.pro.name) }));
    expect(state.setPlan).toHaveBeenCalledWith("Pro");
    expect(state.toast).toHaveBeenCalledWith(
      ru.plans.selectedToast.replace("{name}", ru.plans.pro.name)
    );
  });

  it("toast for Elite shows the localized elite name", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.plans.elite.name) }));
    expect(state.toast).toHaveBeenCalledWith(
      ru.plans.selectedToast.replace("{name}", ru.plans.elite.name)
    );
  });


  it.each(["Free" as const, "Pro" as const, "Elite" as const])(
    "card frame follows the plan: current uses its color, others use border-line (%s)",
    (plan) => {
      state.plan = plan;
      const { cards } = renderPage();
      expect(cards).toHaveLength(3);
      for (const card of cards) {
        const title = card.querySelector("b")?.textContent ?? "";
        const name =
          title === ru.plans[plan.toLowerCase() as "free" | "pro" | "elite"].name
            ? plan
            : null;
        if (name === plan) {
          expect(card.className).not.toContain("border-line");
          expect(card.style.borderColor).toBe(COLORS[plan]);
        } else {
          expect(card.className).toContain("border-line");
          expect(card.style.borderColor).toBe("");
        }
      }
    }
  );

  it("subtitle is rendered once (no '* ' prefixed footnote duplicate)", () => {
    renderPage();
    expect(screen.getAllByText(ru.plans.subtitle)).toHaveLength(1);
    expect(document.body.textContent).not.toContain(`* ${ru.plans.subtitle}`);
  });

  it("current plan shows no select button", () => {
    renderPage();
    expect(screen.getAllByRole("button", { name: /выбрать/i })).toHaveLength(2);
  });
});
