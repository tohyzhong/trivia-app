import "@testing-library/jest-dom";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { open, playing, refusal, stubServer, won } from "./dailyHarness";

afterEach(() => {
  vi.unstubAllGlobals();
});

const untouched = { ...playing, guesses: [], stage: 1 };
const page = {
  puzzles: [
    { date: "2027-04-20", number: 110, status: "won", guesses: 3 },
    { date: "2027-04-19", number: 109, status: "lost", guesses: 6 },
    { date: "2027-04-18", number: 108, status: "playing", guesses: 2 },
    { date: "2027-04-17", number: 107, status: null, guesses: 0 }
  ],
  before: "2027-04-17"
};
const older = {
  puzzles: [{ date: "2027-04-16", number: 106, status: null, guesses: 0 }],
  before: null
};

const archive = (routes = {}) =>
  stubServer({
    "GET /api/daily/today": [untouched],
    "GET /api/daily/archive": [page, older],
    ...routes
  });

const cells = async (number) => {
  const row = (await screen.findByText(`Rizz Daily #${number}`)).closest("tr");
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
};

describe("the archive", () => {
  it("lists today first, then each past day with the player's own result", async () => {
    archive();
    open("/daily/archive");

    expect(await cells(111)).toEqual([
      "21 Apr 2027",
      "Rizz Daily #111Today",
      "- Not played yet",
      "-",
      "Play daily #111"
    ]);
    expect(await cells(110)).toEqual([
      "20 Apr 2027",
      "Rizz Daily #110",
      "✓ Solved",
      "3 / 6",
      "View daily #110"
    ]);
    expect(await cells(109)).toContain("✗ Not solved");
    expect(await cells(108)).toContain("… In progress");
    expect(await cells(107)).toContain("- Not played");
    expect(
      screen.getByText(
        "Past puzzles are for fun and do not change your streak."
      )
    ).toBeInTheDocument();
  });

  it("asks for the days before the last one shown", async () => {
    const calls = archive();
    open("/daily/archive");

    fireEvent.click(
      await screen.findByRole("button", { name: "Show older puzzles" })
    );

    expect(await screen.findByText("Rizz Daily #106")).toBeInTheDocument();
    expect(screen.getByText("Rizz Daily #110")).toBeInTheDocument();
    expect(calls.at(-1).path).toBe("/api/daily/archive?before=2027-04-17");
    expect(
      screen.queryByRole("button", { name: "Show older puzzles" })
    ).not.toBeInTheDocument();
  });

  it("still lists the past days when today has no puzzle", async () => {
    archive({ "GET /api/daily/today": [refusal(503, "No puzzle today.")] });
    open("/daily/archive");

    expect(await cells(110)).toContain("✓ Solved");
    expect(screen.queryByText("Today")).not.toBeInTheDocument();
  });

  it("says why it could not be loaded and offers another try", async () => {
    archive({
      "GET /api/daily/archive": [refusal(500, "Server error."), older]
    });
    open("/daily/archive");

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Rizz Daily #106")).toBeInTheDocument();
  });

  it("opens a past day's puzzle", async () => {
    archive({
      "GET /api/daily/2027-04-20": [{ ...won, date: "2027-04-20", number: 110 }]
    });
    open("/daily/archive");

    fireEvent.click(
      await screen.findByRole("button", { name: "View daily #110" })
    );

    expect(
      await screen.findByRole("heading", { name: "Daily Meme #110" })
    ).toBeInTheDocument();
  });

  it("never puts an address that is no date into a call", async () => {
    const calls = archive();
    open("/daily/..%2F..%2Fauth%2Flogout");

    await screen.findByRole("heading", { name: "Daily Meme #111" });
    expect(calls.map((call) => call.path)).toEqual(["/api/daily/today"]);
  });

  it("is linked from the puzzle of an account", async () => {
    archive();
    open();

    fireEvent.click(
      await screen.findByRole("button", { name: "Past puzzles" })
    );
    expect(
      await screen.findByRole("heading", { name: "Daily Meme archive" })
    ).toBeInTheDocument();
  });
});

const never = () => new Promise(() => {});
const none = { puzzles: [], before: null };

describe("the archive before and after its rows", () => {
  it("says it is loading while nothing has arrived", async () => {
    archive({ "GET /api/daily/archive": [never()] });
    open("/daily/archive");

    expect(await screen.findByText("Loading puzzles…")).toBeInTheDocument();
  });

  it("shows no row until today's has arrived too", async () => {
    let answer;
    archive({
      "GET /api/daily/today": [
        new Promise((resolve) => {
          answer = resolve;
        })
      ]
    });
    open("/daily/archive");
    await screen.findByText("Loading puzzles…");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    answer(untouched);

    expect(await cells(111)).toContain("- Not played yet");
    expect(screen.getByText("Rizz Daily #110")).toBeInTheDocument();
  });

  it("says why today's row is missing when the server failed", async () => {
    archive({ "GET /api/daily/today": [refusal(500, "Server error.")] });
    open("/daily/archive");

    expect(await screen.findByRole("alert")).toHaveTextContent("Server error.");
    expect(await cells(110)).toContain("✓ Solved");
  });

  it("says there are no past puzzles yet", async () => {
    archive({ "GET /api/daily/archive": [none] });
    open("/daily/archive");

    expect(await screen.findByText("No past puzzles yet.")).toBeInTheDocument();
    expect(await cells(111)).toContain("- Not played yet");
  });

  it("names a puzzle by its number alone on a phone", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {}
    }));
    archive();
    open("/daily/archive");

    expect(await screen.findByText("#110")).toBeInTheDocument();
  });

  it("moves focus to the list once the last older page has arrived", async () => {
    archive();
    open("/daily/archive");
    const more = await screen.findByRole("button", {
      name: "Show older puzzles"
    });
    more.focus();

    fireEvent.click(more);

    await screen.findByText("Rizz Daily #106");
    await waitFor(() => expect(screen.getByRole("table")).toHaveFocus());
  });

  it("offers an account when the server refuses the archive to this session", async () => {
    archive({
      "GET /api/daily/archive": [
        refusal(403, "Create an account to play past puzzles.")
      ]
    });
    open("/daily/archive");

    expect(
      await screen.findByRole("link", { name: "Sign up" })
    ).toHaveAttribute("href", "/auth/signup");
    expect(
      screen.queryByRole("button", { name: "Try again" })
    ).not.toBeInTheDocument();
  });
});

describe("a guest", () => {
  const guestPuzzle = { ...untouched, daily: undefined };

  it("plays today's puzzle and is offered an account instead of past ones", async () => {
    archive({ "GET /api/daily/today": [guestPuzzle] });
    open("/daily", { guest: true });

    expect(
      await screen.findByRole("link", { name: "Sign up" })
    ).toHaveAttribute("href", "/auth/signup");
    expect(
      screen.getByText("Sign up to keep a streak and play past puzzles.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Past puzzles" })
    ).not.toBeInTheDocument();
  });

  it("gets the sign-up prompt at the archive's address, and the server is not asked", async () => {
    const calls = archive();
    open("/daily/archive", { guest: true });

    expect(
      await screen.findByRole("link", { name: "Sign up" })
    ).toHaveAttribute("href", "/auth/signup");
    expect(calls).toEqual([]);
  });
});
