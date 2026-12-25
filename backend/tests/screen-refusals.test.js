import { describe, expect, it, vi } from "vitest";
import { draw } from "../game/questionBank.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import JevUsage from "../models/JevUsage.js";
import { fakeClient, useJev } from "./helpers/jevFake.js";
import {
  answering,
  screenNow,
  screenOfDoc,
  waitingClassic
} from "./helpers/screen.js";

useJev();

// The service's day, with `calls` already counted for `user` (no user: the whole app).
const spent = async (user, calls) => {
  vi.stubEnv("JEV_DAILY_CALLS", "200");
  const day = new Date().toISOString().slice(0, 10);
  await JevUsage.create({ day, user, calls });
};

// Each sets one refusal up, and answers the fake service and the calls it should end with.
const REFUSALS = [
  [
    "the switch is off",
    () => {
      vi.stubEnv("JEV_ENABLED", "false");
      return [answering(), 0];
    }
  ],
  [
    "the service never answers",
    () => [fakeClient(() => new Promise(() => {})), 1]
  ],
  [
    "the service fails",
    () => [
      fakeClient(async () => {
        throw new Error("outage");
      }),
      1
    ]
  ],
  ["the reply is empty", () => [fakeClient(async () => ({})), 1]],
  [
    "the app's budget for the day is used up",
    async () => {
      await spent(null, 200);
      return [answering(), 0];
    }
  ]
];

describe("when the service gives no verdict", () => {
  it.each(REFUSALS)(
    "leaves the submission unscreened when %s",
    async (_when, refuse) => {
      const [client, calls] = await refuse();
      const doc = await waitingClassic();
      const before = await ClassicQuestion.findById(doc._id).lean();

      await screenNow(doc);

      expect(client.calls).toHaveLength(calls);
      expect(await ClassicQuestion.findById(doc._id).lean()).toEqual(before);
    }
  );

  it("does not throw when the verdict cannot be stored", async () => {
    answering();
    const doc = await waitingClassic();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(ClassicQuestion, "updateOne").mockRejectedValue(
      new Error("database away")
    );

    await expect(screenNow(doc)).resolves.toBeUndefined();
  });

  it("screens 10 submissions an hour of one account, and no more", async () => {
    const client = answering();
    const doc = await waitingClassic();

    for (let sent = 0; sent < 11; sent++) await screenNow(doc);
    expect(client.calls).toHaveLength(10);

    await screenNow(await waitingClassic({ createdBy: "bea" }));
    expect(client.calls).toHaveLength(11);
  });

  it("refuses an account over its day before counting the app's", async () => {
    await spent("ann", 10);
    const client = answering();

    await screenNow(await waitingClassic());

    expect(client.calls).toHaveLength(0);
    expect(await JevUsage.countDocuments({ user: null })).toBe(0);
  });
});

// The one refusal a player can bring about to dodge the screen: their own allowance. Each sets it
// up and answers the one waiting submission that stays drawable beside the held one, if any.
const OWN_LIMITS = [
  [
    "the account is at its own limit",
    "rate",
    async () => {
      answering();
      // its ten screens passed: it keeps the mark they gave and stays drawable
      const earlier = await waitingClassic();
      for (let sent = 0; sent < 10; sent++) await screenNow(earlier);
      return earlier;
    }
  ],
  [
    "the account's share of the day is used up",
    "share",
    async () => {
      await spent("ann", 10);
      return null;
    }
  ]
];

describe("when the submitter's own allowance stopped the screen", () => {
  it.each(OWN_LIMITS)(
    "holds the submission for an admin when %s",
    async (_when, reason, alsoDrawable) => {
      const earlier = await alsoDrawable();
      const doc = await waitingClassic();
      // a submission the screen was not kept from, so the draw is shown to work
      const drawable = await waitingClassic({ createdBy: "bea" });

      await screenNow(doc);

      expect(await screenOfDoc(doc)).toEqual({
        verdict: "hold",
        reason,
        at: expect.any(Date)
      });
      const { questionIds } = await draw({
        type: "classic",
        count: 10,
        difficulty: 5,
        categories: ["Community"]
      });
      expect(questionIds.map(String).sort()).toEqual(
        [earlier?.id, drawable.id].filter(Boolean).map(String).sort()
      );
    }
  );
});
