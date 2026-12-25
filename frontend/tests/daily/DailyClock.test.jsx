import "@testing-library/jest-dom";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { open, playing, stubServer, won } from "./dailyHarness";

// The browser's own clock is months wrong, and stands still: only the server's counts.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] });
  vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const NOTE =
  "This puzzle's day has ended (midnight UTC), so it does not change your streak.";
const AFTER_MIDNIGHT = "2027-04-22T00:00:05.000Z";

const show = (reply, at, { path = "/daily", guest = false } = {}) => {
  const calls = stubServer({
    "GET /api/daily/today": [reply],
    "GET /api/daily/2027-04-21": [reply],
    "GET /api/knowledgelobby/search": [[]],
    "POST /api/daily/2027-04-21/guess": [won]
  });
  open(path, { guest, ...(at !== undefined && { serverNow: at }) });
  return calls;
};

const box = () => screen.findByRole("combobox", { name: "Your guess" });
const todayLink = () =>
  screen.queryByRole("link", { name: "Play today's puzzle" });

describe("the next puzzle", () => {
  it("counts down to midnight UTC by the server's clock", async () => {
    show(playing, "2027-04-21T16:17:50.000Z");

    expect(await screen.findByText("07:42:10")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(
      "Next puzzle in 07:42:10"
    );
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("offers today's puzzle once the day of the one on screen is over, and says it no longer counts", async () => {
    show(playing, AFTER_MIDNIGHT);

    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Play today's puzzle" })
    ).toHaveAttribute("href", "/daily");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("says nothing of the day, and counts nothing down, until the server has told its time", async () => {
    // A browser clock a month ahead.
    vi.setSystemTime(new Date("2027-05-21T00:00:00.000Z"));
    show(playing, null);

    expect(await box()).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(todayLink()).not.toBeInTheDocument();
  });

  it.each([
    ["an account", playing, false, NOTE],
    [
      "a guest",
      { ...playing, daily: undefined },
      true,
      "This puzzle's day has ended (midnight UTC)."
    ]
  ])(
    "takes the guess box from %s when midnight passes, and offers today's puzzle",
    async (_, reply, guest, note) => {
      const calls = show(reply, "2027-04-21T23:59:58.000Z", { guest });
      expect(await screen.findByText("00:00:02")).toBeInTheDocument();
      expect(await box()).toBeInTheDocument();

      act(() => vi.advanceTimersByTime(3000));

      expect(await screen.findByText(note)).toBeInTheDocument();
      expect(todayLink()).toHaveAttribute("href", "/daily");
      expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
      expect(screen.queryByRole("timer")).not.toBeInTheDocument();
      expect(calls.map((call) => call.key)).toEqual(["GET /api/daily/today"]);
    }
  );

  it("still says so after a past puzzle is finished on this screen", async () => {
    show(playing, AFTER_MIDNIGHT, { path: "/daily/2027-04-21" });
    const input = await box();
    fireEvent.change(input, { target: { value: "Gigachad" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await screen.findByRole("region", { name: "Result" });
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("says nothing of the streak for a puzzle that was finished before", async () => {
    show(won, AFTER_MIDNIGHT);

    await screen.findByRole("link", { name: "Play today's puzzle" });
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});
