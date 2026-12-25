import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Leaderboard from "../src/components/leaderboard/Leaderboard.tsx";
import store from "../src/redux/store.tsx";

ModuleRegistry.registerModules([AllCommunityModule]);

vi.mock("../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const entry = (username, level, prestige) => ({
  username,
  level,
  prestige,
  equipped:
    username === "veteran"
      ? {
          frame: "gigachad-gold",
          colour: "sigma-cyan",
          title: "main-character"
        }
      : {},
  profilePicture: "",
  correctAnswer: 5,
  totalAnswer: 5,
  wonMatches: 1,
  totalMatches: 1,
  rank: 1,
  score: 500
});

afterEach(() => vi.unstubAllGlobals());

describe("The badge in a leaderboard row", () => {
  it("shows each level, and a star on the picture of a player with a prestige", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => ({
        ok: true,
        json: async () =>
          url.includes("/categories")
            ? ["General"]
            : [entry("veteran", 108, 3), entry("newcomer", 4, 0)]
      }))
    );

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/leaderboard/classic/Overall/Overall"]}>
          <Routes>
            <Route
              path="/leaderboard/:gameFormat/:mode/:category"
              element={<Leaderboard />}
            />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    expect(await screen.findByText("Lv 108")).toBeInTheDocument();
    expect(screen.getByText("Lv 4")).toBeInTheDocument();
    // What the player wears: the title under the name, the aura on it.
    expect(screen.getByText("Main Character")).toBeInTheDocument();
    expect(
      screen
        .getAllByText("veteran")
        .some((name) => name.closest(".cosmetic-aura-name"))
    ).toBe(true);
    // The row draws picture and name as one, so the aura surrounds the picture; the link's name
    // then says the frame and the title, which a phone shows as a picture alone.
    const links = screen.getAllByRole("link", {
      name: /Gigachad Gold frame, Main Character title, prestige 3/
    });
    expect(
      links.some((link) =>
        link.querySelector(".cosmetic-aura .cosmetic-avatar")
      )
    ).toBe(true);
    expect(
      screen.queryByRole("columnheader", { name: "Avatar" })
    ).not.toBeInTheDocument();
    // once on the podium, once in the row
    expect(links).toHaveLength(2);
    expect(screen.queryByText("Prestige")).not.toBeInTheDocument();
  });
});
