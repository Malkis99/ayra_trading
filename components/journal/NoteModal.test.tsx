import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getDictionary } from "@/lib/i18n";
import { NoteModal } from "./NoteModal";
import { AddTradeModal } from "../AddTradeModal";

const toast = vi.fn();
const journalState = {
  notes: [],
  saveNote: vi.fn(),
  archiveNote: vi.fn(),
  deleteNote: vi.fn(),
  accounts: [
    {
      id: "acc_1",
      name: "Main",
      type: "personal" as const,
      currency: "USD" as const,
      platform: "manual" as const,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  trades: [],
  strategies: [],
  lastSelectedAccountId: "acc_1",
  lastSelectedInstrument: "",
  preferences: {},
  saveTrade: vi.fn(),
  saveAccount: vi.fn(),
  getTradingPlan: () => undefined,
};
vi.mock("@/lib/context", () => {
  const app = () => ({ dict: getDictionary("ru"), lang: "ru", showToast: toast });
  return { useApp: app, useOptionalApp: app };
});
vi.mock("@/lib/journal/context", () => ({
  useJournal: () => journalState,
}));
vi.mock("@/lib/game-context", () => ({
  useGame: () => ({
    recordNoteSaved: () => ({ xpAwarded: 0 }),
    recordTrade: vi.fn(),
    gameState: { profile: { timezone: "UTC" } },
  }),
}));
vi.mock("@/lib/storage", () => ({
  AppStorage: {
    getActiveSpaceId: () => "space_1",
    getItem: () => null,
    setItem: vi.fn(),
    removeItem: vi.fn(),
  },
}));

function dispatchBeforeUnload(): BeforeUnloadEvent {
  const ev = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
  window.dispatchEvent(ev);
  return ev;
}

describe("NoteModal beforeunload", () => {
  afterEach(() => {
    cleanup();
    toast.mockReset();
  });

  it("prevents beforeunload when note body has text", () => {
    render(<NoteModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Введите текст заметки..."), {
      target: { value: "Идея дня" },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it("does not prevent beforeunload when note is empty", () => {
    render(<NoteModal isOpen onClose={vi.fn()} />);
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("does not prevent beforeunload for whitespace-only body", () => {
    render(<NoteModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Введите текст заметки..."), {
      target: { value: "   " },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("does not prevent beforeunload for whitespace-only title", () => {
    render(<NoteModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Название заметки..."), {
      target: { value: "   " },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("does not prevent beforeunload for whitespace-only title and body", () => {
    render(<NoteModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Название заметки..."), {
      target: { value: "  " },
    });
    fireEvent.change(screen.getByPlaceholderText("Введите текст заметки..."), {
      target: { value: "  " },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("prevents beforeunload when a single tag is added", () => {
    render(<NoteModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Новый тег..."), {
      target: { value: "fvg" },
    });
    fireEvent.keyDown(screen.getByPlaceholderText("Новый тег..."), { key: "Enter" });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it("removes beforeunload listener after modal closes", () => {
    const { rerender } = render(<NoteModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Введите текст заметки..."), {
      target: { value: "Идея дня" },
    });
    rerender(<NoteModal isOpen={false} onClose={vi.fn()} />);
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });
});

describe("AddTradeModal beforeunload", () => {
  afterEach(cleanup);

  it("does not prevent beforeunload for an empty new trade", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("prevents beforeunload when instrument has text", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByTestId("instrument-input"), { target: { value: "EURUSD" } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it("does not prevent beforeunload for whitespace-only instrument", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByTestId("instrument-input"), { target: { value: "   " } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("prevents beforeunload when PnL has text", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("150 / -50"), { target: { value: "150" } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it("does not prevent beforeunload for whitespace-only PnL", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("150 / -50"), { target: { value: "   " } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("prevents beforeunload when R has text", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("2.5 / -1"), { target: { value: "2.5" } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it("does not prevent beforeunload for whitespace-only R", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("2.5 / -1"), { target: { value: "   " } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("prevents beforeunload when notes have text", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Оценка исполнения/ }));
    fireEvent.change(screen.getByPlaceholderText("Заметки по сделке…"), {
      target: { value: "План выполнен" },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it("does not prevent beforeunload for whitespace-only notes", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Оценка исполнения/ }));
    fireEvent.change(screen.getByPlaceholderText("Заметки по сделке…"), {
      target: { value: "   " },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("prevents beforeunload when entry reason has text", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Психология/ }));
    fireEvent.change(screen.getByPlaceholderText("Причина входа по сетапу…"), {
      target: { value: "Пробой уровня" },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it("does not prevent beforeunload for whitespace-only entry reason", () => {
    render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Психология/ }));
    fireEvent.change(screen.getByPlaceholderText("Причина входа по сетапу…"), {
      target: { value: "   " },
    });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it("removes beforeunload listener when drawer closes", () => {
    const { rerender } = render(<AddTradeModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByTestId("instrument-input"), { target: { value: "EURUSD" } });
    rerender(<AddTradeModal isOpen={false} onClose={vi.fn()} />);
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });
});
