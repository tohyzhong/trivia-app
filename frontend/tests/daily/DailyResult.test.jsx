import "@testing-library/jest-dom";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API, open, picture, playing, stubServer, won } from "./dailyHarness";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const result = () => screen.findByRole("region", { name: "Result" });

const solve = async () => {
  stubServer({
    "GET /api/daily/today": [playing],
    "GET /api/knowledgelobby/search": [[]],
    "POST /api/daily/2027-04-21/guess": [won]
  });
  open();
  const box = await screen.findByRole("combobox", { name: "Your guess" });
  fireEvent.change(box, { target: { value: "Gigachad" } });
  fireEvent.keyDown(box, { key: "Enter" });
};

const lost = {
  ...won,
  status: "lost",
  guesses: Array.from({ length: 6 }, (_, i) => ({
    text: `Guess ${i}`,
    near: false
  })),
  share: "Rizz Daily #111 X/6\n🟥🟥🟥🟥🟥🟥"
};

describe("a finished puzzle", () => {
  it("shows the answer, the server's share text and the whole picture, and takes the focus", async () => {
    await solve();

    const card = await result();
    expect(card).toHaveTextContent("The meme was");
    expect(card).toHaveTextContent("✓ Gigachad");
    expect(card).toHaveTextContent("Solved in 2 guesses");
    await waitFor(() => expect(card).toHaveFocus());
    expect(screen.getByTestId("share-text").textContent).toBe(won.share);
    expect(await picture()).toHaveAttribute(
      "src",
      `${API}/api/daily/2027-04-21/stage/6`
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Guess \d \/ 6$/)).not.toBeInTheDocument();
  });

  it("leaves the focus alone when the puzzle was already finished", async () => {
    stubServer({ "GET /api/daily/today": [lost] });
    open();

    const card = await result();
    expect(card).toHaveTextContent("✗ Gigachad");
    expect(card).toHaveTextContent("Not solved");
    expect(card).not.toHaveFocus();
  });
});
