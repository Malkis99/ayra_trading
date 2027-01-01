import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import PlansPage from "./page";

const COLORS: Record<"Free" | "Pro" | "Elite", string> = {
  Free: "rgb(160, 158, 178)",
  Pro: "rgb(163, 138, 209)",
  Elite: "rgb(214, 169, 74)",
};

const state = vi.hoisted(() => ({
  plan: "Free" as "Free" | "Pro" | "Elite",
  status: "ready" as "ready" | "loading" | "unavailable",
}));

vi.mock("@/lib/context", () => ({
  useApp: () => ({ dict: ru }),
}));
vi.mock("@/lib/billing/context", () => ({
  useBilling: () => ({ plan: state.plan, status: state.status }),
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
    state.status = "ready";
  });

  it("does not allow a purchase or local elevation before checkout is enabled", () => {
    renderPage();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getAllByText(ru.plans.comingSoon)).toHaveLength(2);
  });

  it("shows when the server cannot verify a subscription", () => {
    state.status = "unavailable";
    renderPage();
    expect(screen.getByRole("status").textContent).toBe(ru.plans.unavailable);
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

  it("shows exactly one active tier", () => {
    renderPage();
    expect(screen.getAllByText(ru.plans.currentPlan)).toHaveLength(1);
  });
});
