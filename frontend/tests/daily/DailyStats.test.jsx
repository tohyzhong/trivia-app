import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { open, picture, playing, stubServer, won } from "./dailyHarness";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the account's daily record", () => {
  it("shows the streak, the best streak, the plays and the guess distribution", async () => {
    stubServer({ "GET /api/daily/today": [won] });
    open();

    const record = await screen.findByRole("region", { name: "Your record" });
    expect(record).toHaveTextContent("Streak 5");
    expect(record).toHaveTextContent("Best 9");
    expect(record).toHaveTextContent("Played 13");
    const rows = within(
      within(record).getByRole("list", { name: "Guess distribution" })
    ).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "1 guess: 1",
      "2 guesses: 3",
      "3 guesses: 3",
      "4 guesses: 2",
      "5 guesses: 1",
      "6 guesses: 1"
    ]);
  });

  it("is left out for a guest, who has none", async () => {
    stubServer({
      "GET /api/daily/today": [{ ...playing, daily: undefined }]
    });
    open("/daily", { guest: true });
    await picture();

    expect(
      screen.queryByRole("region", { name: "Your record" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/^Streak/)).not.toBeInTheDocument();
  });
});
