import React from "react";
import {
  act,
  screen,
  render,
  fireEvent,
  waitFor
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { expect, vi } from "vitest";
import MatchHistory from "../../src/components/profilepage/MatchHistory.tsx";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";

// Dates render in the local time zone; pin it so the expected strings hold on any machine.
process.env.TZ = "UTC";

global.fetch = vi.fn();

vi.mock("@/store/slices/errorSlice", () => ({
  setError: vi.fn()
}));

const mockMatchData = [
  {
    type: "solo-classic",
    state: "solo",
    totalPlayed: 10,
    correctNumber: 8,
    date: "2025-07-19T16:36:35.000Z",
    difficulty: 3,
    categoryStats: {
      Community: {
        correct: 8,
        total: 10
      }
    },
    answerHistory: {
      1: "missing",
      2: "correct",
      3: "missing",
      4: "correct",
      5: "correct",
      6: "correct",
      7: "wrong",
      8: "correct",
      9: "correct",
      10: "correct"
    },
    playerScoreSummary: {
      blerargh: {
        correct: 8,
        score: 1000
      }
    },
    color: "solo",
    teamScore: 0,
    teamAnswerHistory: {}
  },
  {
    type: "solo-knowledge",
    state: "solo",
    totalPlayed: 10,
    correctNumber: 10,
    date: "2025-07-19T14:02:04.568Z",
    difficulty: 3,
    categoryStats: {
      Community: {
        correct: 10,
        total: 10
      }
    },
    answerHistory: {
      1: "correct",
      2: "correct",
      3: "correct",
      4: "correct",
      5: "correct",
      6: "correct",
      7: "correct",
      8: "correct",
      9: "correct",
      10: "correct"
    },
    playerScoreSummary: {
      blerargh: {
        correct: 10,
        score: 1294
      }
    },
    color: "solo",
    teamScore: 0,
    teamAnswerHistory: {}
  },
  {
    type: "coop-knowledge",
    state: "coop",
    totalPlayed: 3,
    correctNumber: 1,
    date: "2025-07-20T18:42:28.373Z",
    difficulty: 3,
    categoryStats: {
      Overall: {
        correct: 1,
        total: 3
      }
    },
    answerHistory: {
      1: "wrong",
      2: "wrong",
      3: "correct"
    },
    playerScoreSummary: {
      blerargh: {
        correct: 1,
        score: 0
      }
    },
    color: "solo",
    teamScore: 0,
    teamAnswerHistory: {
      1: ["missing"],
      2: ["missing"],
      3: ["missing"]
    }
  },
  {
    type: "versus-classic",
    state: "1st",
    totalPlayed: 10,
    correctNumber: 3,
    date: "2025-07-20T18:34:49.557Z",
    difficulty: 3,
    categoryStats: {
      General: {
        correct: 3,
        total: 10
      }
    },
    answerHistory: {
      1: "correct",
      2: "wrong",
      3: "wrong",
      4: "wrong",
      5: "correct",
      6: "correct",
      7: "wrong",
      8: "wrong",
      9: "wrong",
      10: "wrong"
    },
    playerScoreSummary: {
      blerargh2: {
        correct: 2,
        score: 210
      },
      blerargh: {
        correct: 3,
        score: 310
      }
    },
    color: "win",
    teamScore: 0,
    teamAnswerHistory: {}
  }
];

const renderWithRoute = (ui, { route = "/testuser/matchhistory" } = {}) => {
  window.history.pushState({}, "Test page", route);

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/:username/matchhistory" element={<MatchHistory />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
};

describe("MatchHistory Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.dispatch(setUser({ username: "testuser", role: "user" }));

    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ matchHistory: mockMatchData })
    });
  });

  it("renders answer history dots with correct colors", async () => {
    renderWithRoute("/testuser/matchhistory");
    await screen.findByText(/Sat, 19 Jul 2025, 4:36 PM/i);
    const details = screen.getByText(/Sat, 19 Jul 2025, 4:36 PM/i);
    fireEvent.click(details);

    const dots = screen.getAllByTitle(/Q\d/);
    expect(
      dots.find((d) => d.title.includes("missing")).style.backgroundColor ===
        "gray"
    ).toBeTruthy();
    expect(
      dots.find((d) => d.title.includes("correct")).style.backgroundColor ===
        "green"
    ).toBeTruthy();
    expect(
      dots.find((d) => d.title.includes("wrong")).style.backgroundColor ===
        "red"
    ).toBeTruthy();
  });

  it("renders team answer history if coop mode", async () => {
    renderWithRoute("/testuser/matchhistory");
    await screen.findByText(/Sun, 20 Jul 2025, 6:42 PM/i);
    const details = screen.getByText(/Sun, 20 Jul 2025, 6:42 PM/i);
    fireEvent.click(details);

    await screen.findByText("Team Answer History:");
    expect(screen.getAllByTitle(/Q\d/)).toHaveLength(6);
    const dots = screen.getAllByTitle(/Q\d/);
    expect(
      dots.find((d) => d.title.includes("missing")).style.backgroundColor ===
        "gray"
    ).toBeTruthy();
    expect(
      dots.find((d) => d.title.includes("correct")).style.backgroundColor ===
        "green"
    ).toBeTruthy();
    expect(
      dots.find((d) => d.title.includes("wrong")).style.backgroundColor ===
        "red"
    ).toBeTruthy();
  });

  it("renders player scores with user highlighted", async () => {
    renderWithRoute("/blerargh/matchhistory");
    await screen.findByText(/Sat, 19 Jul 2025, 2:02 PM/i);
    const details = screen.getByText(/Sat, 19 Jul 2025, 2:02 PM/i);
    fireEvent.click(details);

    await screen.findByText("Answer History:");

    expect(screen.getByText("blerargh")).toHaveClass("player-name");
    expect(screen.getByText("1294 Score")).toBeInTheDocument();
    expect(screen.getByText("10 Correct")).toBeInTheDocument();
  });
});

describe("MatchHistory with unusual data", () => {
  beforeEach(() => {
    fetch.mockReset();
    store.dispatch(setUser({ username: "testuser", role: "user" }));
  });

  it("shows an entry from an older game that lacks most fields, and the rest of the list", async () => {
    const legacy = {
      totalPlayed: 5,
      correctNumber: 3,
      date: "2025-07-21T10:00:00.000Z"
    };
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ matchHistory: [legacy, mockMatchData[0]] })
    });

    renderWithRoute("/testuser/matchhistory");

    expect(
      await screen.findByText(/Sat, 19 Jul 2025, 4:36 PM/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Mon, 21 Jul 2025, 10:00 AM/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Mon, 21 Jul 2025, 10:00 AM/i));
    expect(await screen.findByText("Answer History:")).toBeInTheDocument();
  });

  it("shows an entry whose date is missing instead of failing", async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        matchHistory: [{ type: "solo-classic", state: "solo" }]
      })
    });

    renderWithRoute("/testuser/matchhistory");

    expect(await screen.findByText("Unknown date")).toBeInTheDocument();
  });

  it("tells the player when the history cannot be loaded", async () => {
    fetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: "Server error" })
    });

    renderWithRoute("/testuser/matchhistory");

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Server error")
    );
    expect(store.getState().error.success).toBe(false);
  });
});

describe("MatchHistory with unreadable data", () => {
  beforeEach(() => {
    fetch.mockReset();
    store.dispatch(setUser({ username: "testuser", role: "user" }));
  });

  it("shows an entry whose fields are null, and opens its details", async () => {
    const nulled = Object.fromEntries(
      Object.keys(mockMatchData[0]).map((key) => [key, null])
    );
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ matchHistory: [nulled] })
    });

    renderWithRoute("/testuser/matchhistory");

    fireEvent.click(await screen.findByText("Unknown date"));
    expect(await screen.findByText("Answer History:")).toBeInTheDocument();
  });

  it("shows an empty list and says so when the history is not a list", async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ matchHistory: "oops" })
    });

    renderWithRoute("/testuser/matchhistory");

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "The match history could not be read."
      )
    );
    expect(screen.queryByText("Date Finished:")).not.toBeInTheDocument();
    expect(
      screen.getByText("Could not load the match history.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/not played any/)).not.toBeInTheDocument();
  });

  it("keeps the newer player's history when the older reply arrives last", async () => {
    const settle = {};
    fetch.mockImplementation(
      (url) =>
        new Promise((resolve) => {
          const name = url.split("/").pop();
          settle[name] = () =>
            resolve({
              ok: true,
              json: async () => ({
                matchHistory: [{ ...mockMatchData[0], type: `${name}-mode` }]
              })
            });
        })
    );
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/alice/matchhistory"]}>
          <Routes>
            <Route path="/:username/matchhistory" element={<MatchHistory />} />
          </Routes>
          <Link to="/bob/matchhistory">bob</Link>
        </MemoryRouter>
      </Provider>
    );
    await waitFor(() => expect(settle.alice).toBeDefined());
    fireEvent.click(screen.getByText("bob"));
    await waitFor(() => expect(settle.bob).toBeDefined());

    await act(async () => settle.bob());
    await act(async () => settle.alice());

    expect(screen.getByText(/bob-mode/)).toBeInTheDocument();
    expect(screen.queryByText(/alice-mode/)).not.toBeInTheDocument();
  });
});
