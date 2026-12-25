import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import {
  LADDER,
  next,
  open,
  press,
  prestiges,
  ready,
  reads,
  reply,
  server,
  taken
} from "./profileProgressHarness";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

describe("the level on a profile", () => {
  // 290 of 300 is 96.666... percent.
  it("reads the XP in figures and fills the bar to match", async () => {
    const card = await open({ level: 9, xp: 290, xpToNext: 300 });

    expect(within(card).getByText("Level 9")).toBeInTheDocument();
    expect(within(card).getByText("290 / 300 XP")).toBeInTheDocument();
    const bar = within(card).getByRole("progressbar");
    expect(bar.firstChild.style.width).toBe("96.7%");
  });

  it.each([
    ["more XP than the level takes", 130, 100, "100.0%"],
    ["a level with no cost given", 5, undefined, "0.0%"],
    ["a level that costs nothing", 5, 0, "0.0%"]
  ])(
    "keeps the bar inside its track with %s",
    async (_, xp, xpToNext, width) => {
      const card = await open({ level: 2, xp, xpToNext });

      expect(within(card).getByRole("progressbar").firstChild.style.width).toBe(
        width
      );
    }
  );

  it("shows stored fractions of a point rounded down", async () => {
    const card = await open({ level: 1, xp: 42.5 });

    expect(within(card).getByText("42 / 100 XP")).toBeInTheDocument();
  });

  // 1 + 0.5 x 3 prestiges.
  it("stars the picture and says the bonus after a prestige", async () => {
    const card = await open({ prestige: 3 });

    expect(
      within(card).getByRole("img", { name: /prestige 3/ })
    ).toBeInTheDocument();
    expect(
      within(card).getByText("XP bonus x2.5 (Prestige 3).")
    ).toBeInTheDocument();
  });

  it("shows the frame, the title and the aura the player wears", async () => {
    const card = await open({
      equipped: {
        frame: "gigachad-gold",
        colour: "sigma-cyan",
        title: "main-character"
      }
    });

    expect(
      within(card).getByRole("img", {
        name: "Gigachad Gold frame, Main Character title"
      })
    ).toBeInTheDocument();
    expect(within(card).getByText("Main Character")).toBeInTheDocument();
    expect(
      within(card).getByText("testuser").closest(".cosmetic-aura-name")
    ).not.toBeNull();
  });

  it("shows no star and no bonus before the first", async () => {
    const card = await open({});

    expect(
      within(card).queryByRole("img", { name: /prestige/ })
    ).not.toBeInTheDocument();
    expect(within(card).queryByText(/XP bonus/)).not.toBeInTheDocument();
  });
});

const offer = () => screen.queryByRole("button", { name: /^Prestige to/ });

// The levels of the ladder: 50 for the first prestige, 65 for the second.
describe("the Prestige button", () => {
  it.each([
    [0, 49, "Next prestige at level 50, 1 level to go."],
    [1, 37, "Next prestige at level 65, 28 levels to go."],
    [1, 64, "Next prestige at level 65, 1 level to go."]
  ])(
    "is absent after %s prestiges at level %s, which says what is left",
    async (prestige, level, line) => {
      const card = await open({ prestige, level });

      expect(offer()).not.toBeInTheDocument();
      expect(within(card).getByText(line)).toBeInTheDocument();
    }
  );

  it.each([
    [0, 50, "Prestige to P1"],
    [1, 65, "Prestige to P2"]
  ])(
    "is offered after %s prestiges at level %s",
    async (prestige, level, name) => {
      await open({ prestige, level });

      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  );

  // Figures no ladder of today has: the screen shows what it is told.
  it("says the level, bonus and coins the server says", async () => {
    await open({
      prestige: 1,
      level: 70,
      xpMultiplier: 3,
      nextPrestige: { ...next(2, 70, 4, 90), coins: 900 }
    });

    press("Prestige to P2");

    const dialog = within(screen.getByRole("dialog", { name: /P2/ }));
    expect(dialog.getByText("At least 900 coins")).toBeInTheDocument();
    expect(
      dialog.getByText("Next prestige: P3 at level 90.")
    ).toBeInTheDocument();
    expect(
      dialog.getByText("XP bonus: x3.0 now, x4.0 after this prestige.")
    ).toBeInTheDocument();
  });

  it.each([
    ["another player's profile", { level: 50 }, { viewer: "someoneelse" }],
    ["a profile at the last prestige", { level: 400, prestige: 10 }, {}]
  ])("is not on %s", async (_, progress, viewer) => {
    const card = await open(progress, viewer);

    expect(offer()).not.toBeInTheDocument();
    expect(within(card).queryByText(/Next prestige/)).not.toBeInTheDocument();
  });
});

describe("taking a prestige", () => {
  it("first says what it gives and what comes after, and Cancel does nothing", async () => {
    await open(ready);

    press("Prestige to P2");

    const dialog = within(screen.getByRole("dialog", { name: /P2/ }));
    expect(dialog.getByText("Frame: Double Rizz")).toBeInTheDocument();
    // What is left over decides the level coins, so only the least of it is promised.
    expect(dialog.getByText("At least 500 coins")).toBeInTheDocument();
    expect(
      dialog.getByText(
        "↺ The XP left in your level climbs it again and pays its level coins"
      )
    ).toBeInTheDocument();
    expect(
      dialog.getByText("Next prestige: P3 at level 80.")
    ).toBeInTheDocument();
    expect(
      dialog.getByText("XP bonus: x1.5 now, x2.0 after this prestige.")
    ).toBeInTheDocument();

    press("Cancel");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(prestiges()).toHaveLength(0);
  });

  it("sends one request however often the button is pressed, and holds Cancel without a spinner", async () => {
    await open(ready);
    server.prestige = reply(200, taken);
    press("Prestige to P2");

    press("Prestige now");
    fireEvent.click(screen.getByRole("button", { name: /Prestige now/ }));
    const cancel = screen.getByRole("button", { name: "Cancel" });

    expect(cancel).toBeDisabled();
    expect(cancel).toHaveAttribute("aria-busy", "false");
    await screen.findByRole("dialog", { name: "You reached Prestige 2" });
    expect(prestiges()).toHaveLength(1);
  });

  it("leaves the celebration out where motion is to be reduced", async () => {
    vi.stubGlobal("matchMedia", (query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      addEventListener: () => {},
      removeEventListener: () => {}
    }));
    await open(ready);
    server.prestige = reply(200, taken);
    press("Prestige to P2");
    press("Prestige now");

    const dialog = await screen.findByRole("dialog", {
      name: "You reached Prestige 2"
    });

    expect(dialog.querySelector(".prestige-confetti")).toBeNull();
  });

  // The reply lists level-5 again on every prestige; the account has owned it since level 5.
  it("asks the server once, shows only the new frame and reads the profile again", async () => {
    await open(ready);
    server.prestige = reply(200, taken);

    press("Prestige to P2");
    press("Prestige now");

    const dialog = await screen.findByRole("dialog", {
      name: "You reached Prestige 2"
    });
    expect(
      within(dialog).getByText("New frame: Double Rizz")
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent(
      "You are now level 8 with 25 / 275 XP carried over."
    );
    expect(within(dialog).getByText("+675 coins")).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent("+500 coins");
    expect(dialog).not.toHaveTextContent(/level-5|Fresh Spawn/);
    expect(prestiges()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Done" })).toHaveFocus();
    expect(prestiges()[0][1].method).toBe("POST");
    await waitFor(() => expect(reads()).toHaveLength(2));

    press("Done");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("takes the celebration off the page once it has played", async () => {
    await open(ready);
    server.prestige = reply(200, taken);
    press("Prestige to P2");
    press("Prestige now");
    const dialog = await screen.findByRole("dialog", {
      name: "You reached Prestige 2"
    });
    const confetti = () => dialog.querySelector(".prestige-confetti");
    const last = confetti().lastChild;

    // jsdom has no animation events of its own: React listens for the prefixed name there.
    fireEvent(last, new Event("animationend", { bubbles: true }));
    fireEvent(last, new Event("webkitAnimationEnd", { bubbles: true }));

    expect(confetti()).toBeNull();
  });

  // The profile read again is at the last prestige, which offers no further one.
  it("keeps the tenth prestige on screen after the profile is read again", async () => {
    const card = await open({ level: 185, prestige: 9 });
    server.prestige = reply(200, { ...taken, level: 1, prestige: 10 });
    server.after = { level: 1, prestige: 10, ...LADDER[10] };

    press("Prestige to P10");
    press("Prestige now");
    await within(card).findByText("XP bonus x6.0 (Prestige 10).");

    expect(
      screen.getByRole("dialog", { name: "You reached Prestige 10" })
    ).toHaveTextContent("This is the last prestige");
  });

  it("closes and says why when the server refuses, then reads the profile again", async () => {
    await open(ready);
    server.prestige = reply(409, { message: "Not ready to prestige." });

    press("Prestige to P2");
    press("Prestige now");

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: "Not ready to prestige.",
        success: false
      })
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(reads()).toHaveLength(2));
  });
});

// A website can be deployed before the server it asks.
describe("a server that sends less", () => {
  const older = { xpMultiplier: undefined, nextPrestige: undefined };

  it("shows a prestiged profile without the bonus it was not told", async () => {
    const card = await open({ level: 12, prestige: 3, ...older });

    expect(within(card).getByText("Level 12")).toBeInTheDocument();
    expect(within(card).queryByText(/XP bonus/)).not.toBeInTheDocument();
  });

  it("prints no figure for coins the reply does not carry", async () => {
    await open(ready);
    server.prestige = reply(200, { ...taken, coins: undefined });
    press("Prestige to P2");
    expect(
      screen.getByText("\u21ba Level prices start again from the bottom")
    ).toBeInTheDocument();
    press("Prestige now");

    const dialog = await screen.findByRole("dialog", {
      name: "You reached Prestige 2"
    });

    expect(dialog).not.toHaveTextContent(/undefined|coins/);
  });
});
