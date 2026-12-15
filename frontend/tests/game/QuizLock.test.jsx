import "@testing-library/jest-dom";
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import {
  closedRound,
  harness,
  listeners,
  openRound,
  optionButtons,
  passTime,
  player,
  renderQuiz,
  runFrame,
  selection,
  installQuizHarness
} from "./quizRoundHarness.jsx";

vi.mock("../../src/context/SocketContext", async () => {
  const { fakeSocket } = await import("./quizClock.js");
  return { useSocket: () => fakeSocket };
});
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

installQuizHarness();

describe("Lock in on a knowledge screen", () => {
  const knowledgeRound = (overrides = {}) =>
    openRound({
      question: { question: "meme.jpg", difficulty: 1 },
      ownSelection: selection("Doge", false),
      ...overrides
    });
  const type = (text) =>
    act(async () => {
      fireEvent.change(screen.getByPlaceholderText("Meme Name"), {
        target: { value: text }
      });
    });

  it("cannot lock in text that was typed but not confirmed", async () => {
    await renderQuiz(knowledgeRound(), "solo-knowledge");
    expect(screen.getByRole("button", { name: "Lock in" })).toBeEnabled();

    await type("Pepe");

    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });

  it("can lock in when the typed text differs from the confirmed answer only by spaces", async () => {
    await renderQuiz(knowledgeRound(), "solo-knowledge");

    await type("Doge ");

    expect(screen.getByRole("button", { name: "Lock in" })).toBeEnabled();
  });

  it("shows the confirmed answer, not the draft, once the answer is locked", async () => {
    await renderQuiz(knowledgeRound(), "solo-knowledge");
    await type("Pepe");

    act(() =>
      listeners.get("ownSelection")({ ...selection("Doge", true), seq: 5 })
    );

    expect(screen.getByPlaceholderText("Meme Name")).toHaveValue("Doge");
    expect(screen.getByPlaceholderText("Meme Name")).toBeDisabled();
  });

  it("shows the confirmed answer when the player's own time runs out", async () => {
    await renderQuiz(knowledgeRound(), "solo-knowledge");
    await type("Pepe");

    await passTime(31000);
    await runFrame();

    expect(screen.getByPlaceholderText("Meme Name")).toHaveValue("Doge");
  });
});

describe("Lock in", () => {
  it("disables the answers while locked and enables them again on Unlock", async () => {
    await renderQuiz(openRound({ ownSelection: selection(2, false) }));
    expect(optionButtons().every((button) => !button.disabled)).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    });
    expect(harness.requests.at(-1)).toEqual({
      url: expect.stringContaining("/api/lobby/lock/lobby-1"),
      body: { round: 1, locked: true }
    });
    expect(optionButtons().every((button) => button.disabled)).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    });
    expect(harness.requests.at(-1).body).toEqual({ round: 1, locked: false });
    expect(optionButtons().every((button) => !button.disabled)).toBe(true);
    expect(screen.getByRole("button", { name: "Lock in" })).toBeEnabled();
  });

  it("cannot lock in before an answer is picked", async () => {
    await renderQuiz(openRound());

    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });

  it("shows the unlocked state when the lock confirmation arrives after the unlock", async () => {
    await renderQuiz(
      openRound({ ownSelection: { ...selection(2, false), seq: 10 } })
    );
    let release;
    harness.heldLockReply = new Promise((resolve) => {
      release = () =>
        resolve({
          ok: true,
          json: async () => ({
            ownSelection: { ...selection(2, true), seq: 11 }
          })
        });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    });

    // The server locked (seq 11), then unlocked (seq 12); the lock's own reply is still on its way.
    act(() =>
      listeners.get("ownSelection")({ ...selection(2, false), seq: 12 })
    );
    await act(async () => {
      release();
    });

    expect(screen.getByRole("button", { name: "Lock in" })).toBeEnabled();
    expect(optionButtons().every((button) => !button.disabled)).toBe(true);
  });

  it("shows how many players have locked in", async () => {
    await renderQuiz(
      openRound({
        ownSelection: selection(2, false),
        lockedCount: 1,
        playerStates: { tester: player(), rival: player() }
      })
    );

    expect(
      screen.getByRole("button", { name: "Lock in (1/2 locked)" })
    ).toBeInTheDocument();
  });
});

describe("a request the server refuses", () => {
  const refuse = (message) =>
    fetch.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ message })
    });

  it("shows the server's message when Lock in is refused", async () => {
    await renderQuiz(openRound({ ownSelection: selection(2, false) }));
    refuse("Time is up.");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    });

    expect(store.getState().error.errorMessage).toBe("Time is up.");
  });

  it("shows the server's message when Ready is refused", async () => {
    await renderQuiz(closedRound());
    refuse("That round is over.");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Ready/ }));
    });

    expect(store.getState().error.errorMessage).toBe("That round is over.");
  });
});
