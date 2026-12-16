import { describe, it, vi, expect, beforeEach } from "vitest";
import { screen, render, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import Leaderboard from "../src/components/leaderboard/Leaderboard.tsx";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import store from "../src/redux/store.tsx";
import React from "react";
import { act } from "react";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";

ModuleRegistry.registerModules([AllCommunityModule]);

global.fetch = vi.fn();

function renderWithRoute(path) {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/leaderboard/:gameFormat/:mode/:category"
            element={<Leaderboard />}
          />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

vi.mock(
  "../src/components/leaderboard/subcomponents/LeaderboardDropdown",
  () => ({
    default: (props) => (
      <div data-testid="dropdown">
        <button onClick={() => props.setGameFormat("knowledge")}>
          Change Format
        </button>
        <button onClick={() => props.setMode("Solo")}>Change Mode</button>
        <button onClick={() => props.setCategory("Community")}>
          Change Category
        </button>
      </div>
    )
  })
);

vi.mock("../src/components/game/subcomponents/SoundSettings", () => ({
  default: () => <div data-testid="sound-settings">Sound Settings Content</div>
}));

// Mock hooks
vi.mock("../src/hooks/useInitSound", () => ({
  useInitSound: vi.fn()
}));

vi.mock("../src/utils/soundManager", () => ({
  playClickSound: vi.fn()
}));

describe("Leaderboard Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(["General", "Community"])
    });
  });

  it("renders correctly with default route params", async () => {
    await act(() => {
      fetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve([
            {
              username: "test",
              profilePicture: "",
              correctAnswer: 5,
              totalAnswer: 5,
              correctRate: 100,
              wonMatches: 1,
              totalMatches: 1,
              winRate: 100,
              rank: 1,
              score: 500
            }
          ])
      });
      renderWithRoute("/leaderboard/classic/Overall/Overall");
    });

    expect(screen.getByText(/Classic Game/i)).toBeInTheDocument();
    expect(await screen.findByText(/5 Correct Answers/i)).toBeInTheDocument();
    expect(await screen.findByTestId("dropdown")).toBeInTheDocument();
  });

  it("updates route params and fetches leaderboard when dropdown buttons are clicked", async () => {
    await act(() => {
      fetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(["General", "Community"])
      });

      renderWithRoute("/leaderboard/classic/Overall/Overall");
    });

    fireEvent.click(screen.getByText("Change Format"));
    fireEvent.click(screen.getByText("Change Mode"));
    fireEvent.click(screen.getByText("Change Category"));

    await waitFor(() => {
      expect(screen.getByText(/Knowledge Game/i)).toBeInTheDocument();
      expect(screen.getByText(/Solo Mode/i)).toBeInTheDocument();
      expect(screen.getByText(/Community Category/i)).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining(
          "/api/leaderboard/stats?gameFormat=knowledge&mode=solo&category=Community"
        ),
        expect.objectContaining({
          method: "GET",
          credentials: "include"
        })
      );
    });
  });

  it("sound settings button", async () => {
    renderWithRoute("/leaderboard/classic/Overall/Overall");

    fireEvent.click(screen.getByTestId("game-settings-icon"));
    expect(
      await screen.findByText("Sound Settings Content")
    ).toBeInTheDocument();
  });
});

describe("Leaderboard when a request fails", () => {
  const entry = {
    username: "topplayer",
    profilePicture: "",
    correctAnswer: 5,
    totalAnswer: 5,
    wonMatches: 1,
    totalMatches: 1,
    rank: 1,
    score: 500
  };

  // The first stats request succeeds; the next one gets `failure`.
  const answerStats = (failure) => {
    let statsCalls = 0;
    fetch.mockImplementation((url) => {
      if (url.includes("/categories")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(["General"])
        });
      }
      statsCalls += 1;
      return Promise.resolve(
        statsCalls === 1
          ? { ok: true, json: () => Promise.resolve([entry]) }
          : failure
      );
    });
  };

  beforeEach(() => {
    store.dispatch({
      type: "error/clearError"
    });
  });

  it.each([
    [
      "a server error",
      {
        ok: false,
        status: 500,
        json: () => Promise.resolve({ error: "Stats unavailable" })
      },
      "Stats unavailable"
    ],
    [
      "a reply that is not a list",
      {
        ok: true,
        status: 200,
        json: () => Promise.resolve({ unexpected: true })
      },
      "Unexpected response from the server"
    ]
  ])(
    "clears the old rows and shows the cause after %s",
    async (_, failure, message) => {
      answerStats(failure);
      renderWithRoute("/leaderboard/classic/Overall/Overall");
      expect((await screen.findAllByText("topplayer")).length).toBeGreaterThan(
        0
      );

      fireEvent.click(screen.getByText("Change Mode"));

      await waitFor(() =>
        expect(store.getState().error.errorMessage).toBe(message)
      );
      expect(screen.queryAllByText("topplayer")).toHaveLength(0);
    }
  );
});

describe("Leaderboard when replies arrive out of order", () => {
  const entry = {
    username: "topplayer",
    profilePicture: "",
    correctAnswer: 5,
    totalAnswer: 5,
    rank: 1,
    score: 500
  };

  it("shows only the latest selection when an older reply arrives last", async () => {
    const settle = [];
    fetch.mockImplementation((url) => {
      if (url.includes("/categories")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(["General"])
        });
      }
      return new Promise((resolve) => {
        const username = settle.length === 0 ? "oldplayer" : "newplayer";
        settle.push(() =>
          resolve({
            ok: true,
            json: () => Promise.resolve([{ ...entry, username }])
          })
        );
      });
    });
    renderWithRoute("/leaderboard/classic/Overall/Overall");
    await waitFor(() => expect(settle).toHaveLength(1));
    fireEvent.click(screen.getByText("Change Mode"));
    await waitFor(() => expect(settle).toHaveLength(2));

    await act(async () => settle[1]());
    await act(async () => settle[0]());

    expect((await screen.findAllByText("newplayer")).length).toBeGreaterThan(0);
    expect(screen.queryAllByText("oldplayer")).toHaveLength(0);
  });
});

// A row as the server sends it: the server has already ranked it.
const player = (username, correctAnswer, rank, extra = {}) => ({
  username,
  profilePicture: "",
  correctAnswer,
  totalAnswer: 10,
  wonMatches: 0,
  totalMatches: 0,
  score: 0,
  rank,
  ...extra
});

const statsCalls = () =>
  fetch.mock.calls
    .map(([url]) => new URL(url, "http://localhost"))
    .filter((url) => url.pathname.endsWith("/api/leaderboard/stats"));

const answerWith = (...boards) => {
  const replies = [...boards];
  fetch.mockImplementation((url) =>
    Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve(
          url.includes("/categories")
            ? ["General"]
            : (replies.shift() ?? boards[boards.length - 1])
        )
    })
  );
};

// The grid draws its rows after the podium (plain React) shows the same names, so a name alone
// does not say the rows are there: wait for each player's row.
const rowOf = (username) =>
  screen
    .queryAllByText(username)
    .map((element) => element.closest('[role="row"]'))
    .find(Boolean);

const showBoard = async (
  entries,
  path = "/leaderboard/classic/Overall/Overall"
) => {
  answerWith(entries);
  renderWithRoute(path);
  await waitFor(() => {
    for (const { username } of entries) expect(rowOf(username)).toBeTruthy();
  });
};

// The table row of a player: its rank cell text, medal included.
const rankCell = (username) =>
  rowOf(username).querySelector('[col-id="rank"]').textContent;
const podium = () =>
  document.querySelector(".leaderboard-podium-container").textContent;

describe("Leaderboard ranks", () => {
  beforeEach(() => {
    fetch.mockReset();
  });

  it("shows the rank the server gave, equal for players with equal counts", async () => {
    await showBoard([
      player("tiea", 5, 1),
      player("tieb", 5, 1),
      player("third", 3, 2),
      player("fourth", 2, 3),
      player("fifth", 1, 4)
    ]);

    expect(rankCell("tiea")).toBe("🥇 1");
    expect(rankCell("tieb")).toBe("🥇 1");
    expect(rankCell("third")).toBe("🥈 2");
    expect(rankCell("fourth")).toBe("🥉 3");
    expect(rankCell("fifth")).toBe("4");
  });

  it("puts every player of the first three ranks on the podium, ties included", async () => {
    await showBoard([
      player("tiea", 5, 1),
      player("tieb", 5, 1),
      player("tiec", 5, 1),
      player("tied", 5, 1),
      player("second", 3, 2),
      player("fourth", 1, 3),
      player("fifth", 0, 4)
    ]);

    for (const name of ["tiea", "tieb", "tiec", "tied", "second", "fourth"]) {
      expect(podium()).toContain(name);
    }
    expect(podium()).not.toContain("fifth");
  });
});

describe("Leaderboard column sorting", () => {
  beforeEach(() => {
    fetch.mockReset();
  });

  it("asks the server for the statistic of a clicked column and shows its ranking", async () => {
    answerWith(
      [player("bycorrect", 9, 1, { wonMatches: 1 })],
      [player("bywins", 1, 1, { wonMatches: 7 })]
    );
    renderWithRoute("/leaderboard/classic/Overall/Overall");
    await screen.findAllByText("bycorrect");
    expect(statsCalls()[0].searchParams.get("sort")).toBe("correct");

    fireEvent.click(await screen.findByText("Wins"));

    expect((await screen.findAllByText("bywins")).length).toBeGreaterThan(0);
    expect(statsCalls()[1].searchParams.get("sort")).toBe("wonMatches");
    await waitFor(() =>
      expect(screen.queryAllByText("bycorrect")).toHaveLength(0)
    );
  });

  it("does not ask the server again for a column that is a ratio", async () => {
    await showBoard([player("scorer", 5, 1)]);

    fireEvent.click(await screen.findByText("Correct %"));
    await act(async () => {});

    expect(statsCalls()).toHaveLength(1);
  });

  it("asks for a category whose name holds an ampersand as one value", async () => {
    await showBoard(
      [player("slanger", 5, 1)],
      "/leaderboard/classic/Solo/Slang%20%26%20Acronyms"
    );

    const query = statsCalls()[0].searchParams;
    expect(query.get("category")).toBe("Slang & Acronyms");
    expect(query.get("mode")).toBe("solo");
  });
});
