import { afterEach, beforeEach, describe, expect, it } from "vitest";
import DailyAttempt from "../models/DailyAttempt.js";
import { signLink } from "../utils/links.js";
import {
  TODAY,
  account,
  guess,
  on,
  poolQuestion,
  restoreDay
} from "./helpers/daily.js";
import { request } from "./helpers/testApp.js";

beforeEach(() => on(TODAY));
afterEach(restoreDay);

describe("deleting an account", () => {
  it("removes its puzzle plays and nobody else's", async () => {
    await poolQuestion();
    const leaver = await account();
    const stays = await account();
    await guess(leaver, "NPC");
    await guess(stays, "NPC");

    const res = await request.post("/api/settings/verify-action").send({
      action: "delete-account",
      token: signLink(
        "delete-account",
        { sub: leaver.id, email: leaver.email },
        "1h"
      )
    });

    expect(res.status).toBe(200);
    const left = await DailyAttempt.find().lean();
    expect(left.map(({ user }) => user)).toEqual([stays.username]);
  });
});
