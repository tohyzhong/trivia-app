import { APIError } from "@typesafe-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { judgeNearMisses } from "../game/judge.js";
import JevUsage from "../models/JevUsage.js";
import JudgedAnswer from "../models/JudgedAnswer.js";
import { hit } from "../utils/limits.js";
import { fakeClient, useJev, YES } from "./helpers/jevFake.js";
import {
  lobbyWith,
  says,
  stored,
  useFreshQuestion
} from "./helpers/judgeLobby.js";

useJev();
useFreshQuestion();

const typed = { ann: "bad luck brain" };
const down = async () => {
  throw new Error("down");
};

describe("calls that are not repeated", () => {
  it("does not ask again when a close is retried after a timeout", async () => {
    const client = fakeClient(() => new Promise(() => {}));
    await judgeNearMisses(lobbyWith(typed));

    const accepted = await judgeNearMisses(lobbyWith(typed));

    expect(accepted.size).toBe(0);
    expect(client.calls).toHaveLength(1);
  });

  it("still asks about another text after a failed call", async () => {
    const client = fakeClient(down);
    await judgeNearMisses(lobbyWith(typed));

    await judgeNearMisses(lobbyWith({ ann: "bad luck briam" }));

    expect(client.calls).toHaveLength(2);
  });

  it.each([
    [29_000, 1],
    [31_000, 2]
  ])(
    "has made %i ms after a failure %i call(s) for that text",
    async (later, calls) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const client = fakeClient(down);
      await judgeNearMisses(lobbyWith(typed));
      await vi.advanceTimersByTimeAsync(later);

      await judgeNearMisses(lobbyWith(typed));

      expect(client.calls).toHaveLength(calls);
    }
  );

  it("scores by a verdict that was stored while the service was answering", async () => {
    const lobby = lobbyWith(typed);
    fakeClient(async () => {
      await JudgedAnswer.create({
        questionId: lobby.gameState.question._id,
        canonical: "bad luck brian",
        norm: "bad luck brain",
        accepted: false
      });
      return structuredClone(YES);
    });

    const accepted = await judgeNearMisses(lobby);

    expect(accepted.size).toBe(0);
    expect(await stored()).toEqual([
      { norm: "bad luck brain", accepted: false }
    ]);
  });
});

// The day's share of one account at a cap of 1,000.
const atDailyCap = (user) =>
  JevUsage.create({
    day: new Date().toISOString().slice(0, 10),
    user,
    calls: 50
  });
const atRateLimit = (user) => {
  for (let n = 0; n < 30; n++) hit(`jev:near-miss:${user}`, 30, 600_000);
};
const callsOf = async (user) =>
  (await JevUsage.findOne({ user }).lean())?.calls ?? 0;

describe("when the account that would pay is refused", () => {
  const both = { ann: "bad luck brain", bob: "bad luck brain" };

  it.each([
    ["its daily cap", atDailyCap],
    ["its rate limit", atRateLimit]
  ])("asks on the next player's share at %s", async (_, exhaust) => {
    const client = fakeClient();
    await exhaust("ann");

    const accepted = await judgeNearMisses(lobbyWith(both));

    expect(accepted.size).toBe(1);
    expect(client.calls).toHaveLength(1);
    expect(await callsOf("bob")).toBe(1);
  });

  it("tries one other player only", async () => {
    const client = fakeClient();
    await atDailyCap("ann");
    await atDailyCap("bob");

    const accepted = await judgeNearMisses(
      lobbyWith({ ...both, cat: "bad luck brain" })
    );

    expect(accepted.size).toBe(0);
    expect(client.calls).toHaveLength(0);
  });

  it("asks for a later player once everyone before was at the cap", async () => {
    const client = fakeClient();
    await atDailyCap("ann");
    await judgeNearMisses(lobbyWith(typed));

    const accepted = await judgeNearMisses(
      lobbyWith({ bob: "bad luck brain" })
    );

    expect(accepted.size).toBe(1);
    expect(client.calls).toHaveLength(1);
  });

  it("remembers a busy service when the next player has no share left", async () => {
    const client = fakeClient(async () => {
      throw APIError.fromResponse(429, undefined, new Headers());
    });
    await atDailyCap("bob");
    await judgeNearMisses(lobbyWith(both));

    await judgeNearMisses(lobbyWith(both));

    expect(client.calls).toHaveLength(1);
  });

  it("makes one call and charges one account when the service is busy", async () => {
    const client = fakeClient(async () => {
      throw APIError.fromResponse(429, undefined, new Headers());
    });

    await judgeNearMisses(lobbyWith(both));
    await judgeNearMisses(lobbyWith(both));

    expect(client.calls).toHaveLength(1);
    expect(await callsOf("ann")).toBe(1);
    expect(await callsOf("bob")).toBe(0);
  });

  it("does not spend a second share when the call itself fails", async () => {
    const client = fakeClient(down);

    await judgeNearMisses(lobbyWith(both));

    expect(client.calls).toHaveLength(1);
    expect(await callsOf("bob")).toBe(0);
  });
});

describe("when the app's day of calls is spent", () => {
  it("takes no unit from the accounts at any close of the text", async () => {
    await JevUsage.create({
      day: new Date().toISOString().slice(0, 10),
      user: null,
      calls: 1000
    });
    const client = fakeClient();
    const both = { ann: "bad luck brain", bob: "bad luck brain" };

    await judgeNearMisses(lobbyWith(both));
    await judgeNearMisses(lobbyWith(both));

    expect(client.calls).toHaveLength(0);
    expect(await callsOf("ann")).toBe(0);
    expect(await callsOf("bob")).toBe(0);
  });
});

describe("a verdict of an answer that was edited since", () => {
  it("is not used", async () => {
    fakeClient(says(0.95));
    await judgeNearMisses(lobbyWith(typed));
    const client = fakeClient(says(0.1));

    const accepted = await judgeNearMisses(
      lobbyWith(typed, { canonical: "Bad Luck Bryan" })
    );

    expect(accepted.size).toBe(0);
    expect(client.calls).toHaveLength(1);
  });

  it("still holds when only the answer's capitals changed", async () => {
    const client = fakeClient(says(0.95));
    await judgeNearMisses(lobbyWith(typed));

    const accepted = await judgeNearMisses(
      lobbyWith(typed, { canonical: "bad luck BRIAN" })
    );

    expect(accepted.size).toBe(1);
    expect(client.calls).toHaveLength(1);
  });
});

describe("the other names sent with the answer", () => {
  it.each([
    [["Brian", 5, null, {}, ["Bryan"]], ["Brian"]],
    ["Brian", []],
    [null, []],
    [{ length: 1 }, []]
  ])("are the strings of %j", async (aliases, sent) => {
    const client = fakeClient();

    const accepted = await judgeNearMisses(lobbyWith(typed, { aliases }));

    expect(accepted.size).toBe(1);
    expect(client.calls[0].request.state.aliases).toEqual(sent);
  });
});

describe("the calls of one close", () => {
  it("are all under way at once for ten different texts", async () => {
    const texts = [
      "bad luck brain",
      "bad luck briam",
      "bad luck bryan",
      "bad lick brian",
      "bad luck brin",
      "bsd luck brian",
      "bad lack brian",
      "vad luck brian",
      "bad luk brian",
      "bad luck rian"
    ];
    // No call is answered before all ten have arrived: one after another would run out of time.
    let arrived = 0;
    let answerAll;
    const all = new Promise((resolve) => {
      answerAll = resolve;
    });
    const client = fakeClient(async () => {
      if (++arrived === texts.length) answerAll();
      await all;
      return structuredClone(YES);
    });

    const accepted = await judgeNearMisses(
      lobbyWith(
        Object.fromEntries(texts.map((text, i) => [`player${i}`, text]))
      )
    );

    expect(client.calls).toHaveLength(10);
    expect(accepted.size).toBe(10);
  });
});
