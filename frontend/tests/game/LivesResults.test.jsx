import "@testing-library/jest-dom";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Standings from "../../src/components/game/results/Standings.tsx";

const line = (score, place) => ({
  score,
  ...(place && { place }),
  accuracy: { correct: 1, played: 2 },
  bestStreak: 1,
  coins: 0,
  rounds: ["right", "wrong"]
});

const show = (results) =>
  render(<Standings results={results} profilePictures={{}} />);

// Name and place of each line of the standings, in the order shown.
const standings = () =>
  within(screen.getByRole("table", { name: "Final standings" }))
    .getAllByRole("rowheader")
    .map((name) => [
      name.textContent,
      name.closest(".results-row").querySelector(".results-place").textContent
    ]);
const step = (name) =>
  within(screen.getByRole("list", { name: "Podium" }))
    .getByText(name)
    .closest("li")
    .querySelector(".results-step").textContent;

describe("the places of a Last Meme Standing match", () => {
  it("puts the winner first even with fewer points than one knocked out", () => {
    show({ bob: line(500, 2), amy: line(300, 1), cat: line(0, 3) });

    expect(standings()).toEqual([
      ["amy", "1"],
      ["bob", "2"],
      ["cat", "3"]
    ]);
    expect([step("amy"), step("bob"), step("cat")]).toEqual([
      "1st",
      "2nd",
      "3rd"
    ]);
  });

  it("shares a place between those the server ties", () => {
    show({ amy: line(300, 1), bob: line(200, 1), cat: line(900, 3) });

    expect(standings()).toEqual([
      ["amy", "1"],
      ["bob", "1"],
      ["cat", "3"]
    ]);
    expect([step("amy"), step("bob")]).toEqual(["1st", "1st"]);
  });

  it("places by score where the server sends no place", () => {
    show({ amy: line(300), bob: line(500) });

    expect(standings()).toEqual([
      ["bob", "1"],
      ["amy", "2"]
    ]);
  });
});
