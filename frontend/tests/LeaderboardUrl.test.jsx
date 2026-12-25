import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate
} from "react-router-dom";
import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import store from "../src/redux/store";
import LeaderboardRoutes from "../src/components/leaderboard/LeaderboardRoutes";
import LeaderboardPodium from "../src/components/leaderboard/subcomponents/LeaderboardPodium";
import { resolveBoard } from "../src/components/leaderboard/boards";

ModuleRegistry.registerModules([AllCommunityModule]);

vi.mock("../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));
vi.mock("../src/components/game/subcomponents/SoundSettings", () => ({
  default: () => <div>Sound settings</div>
}));

const player = (username, extra = {}) => ({
  username,
  profilePicture: "",
  correctAnswer: 5,
  totalAnswer: 10,
  wonMatches: 0,
  totalMatches: 0,
  score: 0,
  rank: 1,
  ...extra
});

const Probe = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="location">{pathname}</span>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
};

const answerWith = (stats = [player("topplayer")]) => {
  global.fetch = vi.fn((url) =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: async () =>
        url.includes("/categories") ? ["General", "Slang & Acronyms"] : stats
    })
  );
};

const statsRequests = () =>
  global.fetch.mock.calls
    .map(([url]) => new URL(url, "http://localhost"))
    .filter((url) => url.pathname.endsWith("/api/leaderboard/stats"));

const renderAt = (entries, index = entries.length - 1) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={entries} initialIndex={index}>
        <Probe />
        <Routes>
          <Route path="/leaderboard/*" element={<LeaderboardRoutes />} />
          <Route path="*" element={<p>Elsewhere</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const where = () => screen.getByTestId("location").textContent;
const choose = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  answerWith();
});

describe("the leaderboard address", () => {
  it("does not trap Back when the bare address was redirected to the default board", async () => {
    renderAt(["/play", "/leaderboard"]);
    await waitFor(() =>
      expect(where()).toBe("/leaderboard/classic/Overall/Overall")
    );

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(where()).toBe("/play");
  });

  it.each([
    "/leaderboard/foo/bar/baz",
    "/leaderboard/classic/Nowhere/Overall",
    "/leaderboard/classic",
    "/leaderboard/foo/Solo/Overall"
  ])(
    "shows the default board for the address %s, without asking for it",
    async (path) => {
      renderAt(["/play", path]);

      await waitFor(() =>
        expect(where()).toBe("/leaderboard/classic/Overall/Overall")
      );
      await screen.findAllByText("topplayer");
      for (const request of statsRequests()) {
        expect(request.searchParams.get("gameFormat")).toBe("classic");
        expect(request.searchParams.get("mode")).toBe("overall");
      }
    }
  );

  it("shows the board of the address and follows Back and Forward", async () => {
    renderAt(["/leaderboard/classic/Overall/Overall"]);
    await screen.findAllByText("topplayer");

    choose("Mode", "Solo");
    expect(where()).toBe("/leaderboard/classic/Solo/Overall");
    expect(screen.getByText(/Solo Mode/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(where()).toBe("/leaderboard/classic/Overall/Overall");
    expect(screen.getByText(/All Modes/)).toBeInTheDocument();
    expect(screen.getByLabelText("Mode")).toHaveValue("Overall");
  });
});

describe("the board a partial address stands for", () => {
  it.each(["classic", "knowledge"])(
    "is the default board for a %s address without a category",
    (gameFormat) => {
      expect(resolveBoard({ gameFormat, mode: "Solo" })).toEqual({
        gameFormat: "classic",
        mode: "Overall",
        category: "Overall"
      });
    }
  );
});

describe("choosing another board", () => {
  it("opens the knowledge board of the same mode when the format changes, with a category it has", async () => {
    renderAt(["/leaderboard/classic/Solo/General"]);
    await screen.findAllByText("topplayer");
    const before = statsRequests().length;

    choose("Game Type", "knowledge");

    expect(where()).toBe("/leaderboard/knowledge/Solo/Overall");
    await waitFor(() => expect(statsRequests().length).toBe(before + 1));
    const last = statsRequests().at(-1).searchParams;
    expect(last.get("gameFormat")).toBe("knowledge");
    expect(last.get("category")).toBe("overall");
  });

  it("replaces a category the knowledge format does not have when the address holds one", async () => {
    renderAt(["/play", "/leaderboard/knowledge/Solo/General"]);

    await waitFor(() =>
      expect(where()).toBe("/leaderboard/knowledge/Solo/Overall")
    );
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(where()).toBe("/play");
  });

  it("keeps a category name with an ampersand in one address segment", async () => {
    renderAt(["/leaderboard/classic/Overall/Overall"]);
    await screen.findAllByText("topplayer");
    await screen.findByRole("option", { name: "Slang & Acronyms" });

    choose("Category", "Slang & Acronyms");

    expect(where()).toBe("/leaderboard/classic/Overall/Slang%20%26%20Acronyms");
    expect(screen.getByText(/Slang & Acronyms Category/)).toBeInTheDocument();
  });
});

describe("the leaderboard table", () => {
  it("names each link to a player after the player it shows", async () => {
    renderAt(["/leaderboard/classic/Overall/Overall"]);

    expect(
      (await screen.findAllByRole("link", { name: /topplayer/ })).length
    ).toBeGreaterThan(0);
  });

  it("keeps the table on screen while a new ranking loads", async () => {
    const wins = [player("bywins", { wonMatches: 7 })];
    let answer;
    answerWith([player("topplayer", { wonMatches: 1 })]);
    const first = global.fetch;
    global.fetch = vi.fn((url, ...rest) =>
      url.includes("sort=wonMatches")
        ? new Promise((resolve) => {
            answer = () =>
              resolve({ ok: true, status: 200, json: async () => wins });
          })
        : first(url, ...rest)
    );
    renderAt(["/leaderboard/classic/Overall/Overall"]);
    await screen.findAllByText("topplayer");
    const table = document.querySelector(".ag-theme-alpine");

    fireEvent.click(await screen.findByText("Wins"));
    await waitFor(() => expect(answer).toBeDefined());

    expect(table).toBeInTheDocument();
    await act(async () => answer());
    expect((await screen.findAllByText("bywins")).length).toBeGreaterThan(0);
    expect(document.querySelector(".ag-theme-alpine")).toBe(table);
  });
});

describe("the podium", () => {
  it("shows a score with thousands separators", () => {
    render(
      <MemoryRouter>
        <LeaderboardPodium
          podiumData={[player("scorer", { score: 1234567 })]}
          sortField="score"
        />
      </MemoryRouter>
    );

    expect(screen.getByText("1,234,567")).toBeInTheDocument();
  });

  // -1 is how the table marks a player with nothing to divide by.
  it.each([
    ["correctRate", { correctRate: 87.5 }, "87.50% Correct"],
    ["correctRate", { correctRate: -1 }, "N.A. Correct"],
    ["winRate", { winRate: 33.333 }, "33.33% Won"],
    ["winRate", { winRate: -1 }, "N.A. Won"]
  ])("says what a ranking by %s means for %j", (sortField, stats, text) => {
    render(
      <MemoryRouter>
        <LeaderboardPodium
          podiumData={[player("ratio", stats)]}
          sortField={sortField}
        />
      </MemoryRouter>
    );

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe("the columns of a board", () => {
  const header = (name) => screen.queryByRole("columnheader", { name });

  // The column count is checked too: it is set before every header is drawn, so a missing header is not
  // just one still to come.
  it.each([
    ["Overall", true, "9"],
    ["General", false, "5"]
  ])(
    "on the %s board, list matches and score: %s",
    async (category, countsThem, columns) => {
      renderAt([`/leaderboard/classic/Overall/${category}`]);
      await screen.findAllByText("topplayer");

      await waitFor(() => {
        expect(screen.getByRole("grid")).toHaveAttribute(
          "aria-colcount",
          columns
        );
        expect(header("Correct %")).toBeInTheDocument();
        for (const name of ["Win %", "Score"]) {
          expect(header(name) !== null).toBe(countsThem);
        }
      });
    }
  );
});
