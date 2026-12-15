import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { interleave } from "./helpers/interleave.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

const newHost = async () => {
  const { username } = await createUser();
  return { username, cookie: await loginAs(request, { username }) };
};
const create = (host) =>
  request
    .post("/api/knowledgelobby/create")
    .set("Cookie", host.cookie)
    .send({ gameType: "solo-knowledge", player: host.username });

describe("creating a knowledge lobby twice", () => {
  it("tells a host who already has a lobby so", async () => {
    const host = await newHost();
    expect((await create(host)).status).toBe(201);

    const again = await create(host);

    expect(again.status).toBe(409);
    expect(again.body).toEqual({ message: "Player already in a lobby." });
    expect(await Lobby.countDocuments({ host: host.username })).toBe(1);
  });

  it("tells the request that loses a race with another create by the same host the same, and keeps one lobby", async () => {
    const host = await newHost();
    // The other create lands after this one passed its checks and before it stores its lobby.
    interleave("insertOne", {
      matches: () => true,
      during: async () => expect((await create(host)).status).toBe(201)
    });

    const loser = await create(host);

    expect(loser.status).toBe(409);
    expect(loser.body).toEqual({ message: "Player already in a lobby." });
    expect(await Lobby.countDocuments({ host: host.username })).toBe(1);
  });

  it("answers 500 for a write that fails for another reason, and logs it", async () => {
    const host = await newHost();
    const failure = new Error("database down");
    vi.spyOn(Lobby.collection, "insertOne").mockRejectedValue(failure);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await create(host);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Error creating lobby" });
    expect(logged).toHaveBeenCalledWith(failure);
  });
});
