import { afterEach, describe, expect, it, vi } from "vitest";
import Friend from "../models/Friend.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

const add = (from, to) =>
  request
    .put(`/api/friends/${from.username}/add`)
    .set("Cookie", from.cookie)
    .send({ friendUsername: to.username });

describe("the answer to adding a friend", () => {
  it("says the two are friends once both have added each other", async () => {
    const first = await createUser();
    const second = await createUser();

    const asked = await add(first, second);
    const accepted = await add(second, first);

    expect(asked.body.message).toBe(
      "Friend request sent. Waiting for the other user to add you back."
    );
    expect(accepted.status).toBe(200);
    expect(accepted.body.message).toBe("You are now friends!");
  });

  it("is a server error that hides the cause when the request cannot be stored", async () => {
    const first = await createUser();
    const second = await createUser();
    const failure = new Error("write refused");
    vi.spyOn(Friend.collection, "insertOne").mockRejectedValue(failure);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await add(first, second);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Server error" });
    expect(log).toHaveBeenCalledWith(failure);
  });
});
