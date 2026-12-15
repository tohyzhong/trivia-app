import { beforeEach, describe, expect, it } from "vitest";
import Friend from "../models/Friend.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

let viewer;

beforeEach(async () => {
  viewer = await createUser({ username: "viewer" });
  await createUser({ username: "target" });
  await Friend.create({ from: "viewer", to: "target" });
});

describe("what a player is told for another player's friend list", () => {
  it.each([
    ["all", { mutual: false, incoming: true }],
    ["add", { friendUsername: "viewer" }],
    ["remove", { friendUsername: "viewer" }]
  ])("answers 403 with a message for %s", async (route, body) => {
    const send = route === "all" ? request.post : request.put;

    const res = await send(`/api/friends/target/${route}`)
      .set("Cookie", viewer.cookie)
      .send(body);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: "Request Unauthorised." });
  });
});
