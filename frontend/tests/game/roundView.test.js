import { describe, expect, it } from "vitest";
import { roundView } from "../../src/components/game/quiz/roundView.ts";

const OPENED = Date.parse("2026-01-01T00:00:00.000Z");
const DEADLINE = OPENED + 10_000;

// An open round whose base cutoff is 10 s after it opened.
const round = (playerStates, extra = {}) => ({
  currentQuestion: 0,
  answerRevealed: false,
  lastUpdate: new Date(OPENED),
  deadlineAt: new Date(DEADLINE).toISOString(),
  playerStates,
  ...extra
});
const viewOf = (state, now, username = "me") =>
  roundView(state, now, username, 10);

describe("roundView: who the player is still waiting on", () => {
  // 500 ms past the base cutoff: the player's own time (no Add Time) is up.
  const NOW = DEADLINE + 500;

  it("counts the others whose Add Time still runs and says when the last one ends", () => {
    const view = viewOf(
      round({
        me: {},
        ann: { extraMs: 2000 },
        bob: { extraMs: 5000 },
        cat: { extraMs: 300 },
        dan: { extraMs: 500 },
        eve: {}
      }),
      NOW
    );

    // ann ends in 1.5 s, bob in 4.5 s; cat ended before now and dan ends exactly now.
    expect(view.timeUp).toBe(true);
    expect(view.waitingOn).toEqual({ count: 2, secondsLeft: 5 });
  });

  it("does not count the player's own Add Time", () => {
    const view = viewOf(
      round({ me: { extraMs: 200 }, bob: { extraMs: 5000 } }),
      NOW
    );

    expect(view.waitingOn).toEqual({ count: 1, secondsLeft: 5 });
  });

  it("waits on nobody when every other Add Time is over", () => {
    const view = viewOf(round({ me: {}, ann: { extraMs: 300 }, bob: {} }), NOW);

    expect(view.timeUp).toBe(true);
    expect(view.waitingOn).toBeNull();
  });

  it("does not wait on a player who has left", () => {
    const view = viewOf(
      round({
        me: {},
        gone: { extraMs: 5000, absent: true },
        ann: { extraMs: 2000 }
      }),
      NOW
    );

    expect(view.waitingOn).toEqual({ count: 1, secondsLeft: 2 });
  });

  it("shows no waiting while the player's own time still runs", () => {
    const view = viewOf(
      round({ me: { extraMs: 5000 }, ann: { extraMs: 2000 } }),
      NOW
    );

    expect(view.timeUp).toBe(false);
    expect(view.timeLeftMs).toBe(4500);
    expect(view.waitingOn).toBeNull();
  });
});

describe("roundView: who is present", () => {
  it("counts players who have not left, and the ready ones among them", () => {
    const view = viewOf(
      round({
        me: {},
        ann: { ready: true },
        gone: { ready: true, absent: true }
      }),
      OPENED
    );

    expect(view.playerCount).toBe(2);
    expect(view.readyCount).toBe(1);
  });

  it("reads a player the frame does not list as not ready, with the base time", () => {
    const view = viewOf(round({ ann: { ready: true } }), OPENED + 4000);

    expect(view.ready).toBe(false);
    expect(view.timeLeftMs).toBe(6000);
    expect(view.waitingOn).toBeNull();
  });

  it("reports the player's own ready state", () => {
    const view = viewOf(round({ me: { ready: true } }), OPENED);

    expect(view.ready).toBe(true);
  });
});

describe("roundView: the time bar", () => {
  it("fills in proportion to the time left of the player's own window", () => {
    const view = viewOf(round({ me: { extraMs: 10_000 } }), OPENED + 5000);

    // 15 s left of a 20 s window.
    expect(view.barPercent).toBe(75);
  });

  it("stays empty when the window has no length", () => {
    const state = round(
      { me: {} },
      { deadlineAt: new Date(OPENED).toISOString() }
    );

    expect(viewOf(state, OPENED - 500).barPercent).toBe(0);
  });
});

describe("roundView: the intermission", () => {
  const revealed = (extra) =>
    round({ me: {} }, { answerRevealed: true, ...extra });

  it("counts the whole seconds left once the answer is revealed", () => {
    const state = revealed({
      intermissionEnd: new Date(DEADLINE + 2500).toISOString()
    });

    expect(viewOf(state, DEADLINE).intermissionLeftS).toBe(3);
    expect(viewOf(state, DEADLINE + 9000).intermissionLeftS).toBe(0);
  });

  it("announces nothing before the answer is revealed", () => {
    const state = round(
      { me: {} },
      { intermissionEnd: new Date(DEADLINE + 2500).toISOString() }
    );

    expect(viewOf(state, DEADLINE).intermissionLeftS).toBeNull();
  });

  it("announces nothing when the server has not published an end", () => {
    expect(viewOf(revealed({}), DEADLINE).intermissionLeftS).toBeNull();
    expect(
      viewOf(revealed({ intermissionEnd: null }), DEADLINE).intermissionLeftS
    ).toBeNull();
  });
});

describe("roundView: the reading time on the bar", () => {
  const percent = (playerStates, extra) =>
    viewOf(round(playerStates, extra), OPENED).readingPercent;

  it("is its share of the player's own time, which Add Time lengthens", () => {
    expect(percent({ me: {} }, { readingMs: 2000 })).toBe(20);
    expect(percent({ me: { extraMs: 5000 } }, { readingMs: 3000 })).toBe(20);
  });

  it("is nothing once revealed, or in a round with none", () => {
    expect(percent({ me: {} }, { readingMs: 2000, answerRevealed: true })).toBe(
      0
    );
    expect(percent({ me: {} }, {})).toBe(0);
  });
});
