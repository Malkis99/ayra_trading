import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AwakeningActions } from "./AwakeningActions";

afterEach(cleanup);
describe("AwakeningActions", () => {
  it("keeps separate labelled actions and delegates without changing navigation", () => {
    const onBack = vi.fn(), onNext = vi.fn(), onSkip = vi.fn();
    render(<AwakeningActions backLabel="Back" nextLabel="Continue" backDisabled={false} nextDisabled={false} busy={false} onBack={onBack} onNext={onNext}><button onClick={onSkip}>Skip</button></AwakeningActions>);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("preserves disabled guards and an accessible name while checking the nickname", () => {
    const onBack = vi.fn(), onNext = vi.fn();
    render(<AwakeningActions backLabel="Назад" nextLabel="Продолжить" backDisabled nextDisabled busy onBack={onBack} onNext={onNext} />);
    const back = screen.getByRole("button", { name: "Назад" }), next = screen.getByRole("button", { name: "Продолжить" });
    expect(back.hasAttribute("disabled")).toBe(true);
    expect(next.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(back); fireEvent.click(next);
    expect(onBack).not.toHaveBeenCalled(); expect(onNext).not.toHaveBeenCalled();
  });
});
