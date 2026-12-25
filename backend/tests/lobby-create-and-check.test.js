import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

const create = (cookie) =>
  request
    .post("/api/lobby/create")
    .set("Cookie", cookie)
    .send({ gameType: "solo-classic" });

describe("creating a lobby", () => {
  it("answers 409 to a host who already has a lobby", async () => {
    const lobby = await createLobby({ members: 1, type: "solo-classic" });

    const res = await create(lobby.host.cookie);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Player already in a lobby." });
  });

  it("answers 409 to the create that loses to a create by the same host", async () => {
    await createLobby({ members: 1 }); // stores the questions a lobby needs
    const host = await createUser();
    // The second create lands between the first one's checks and its insert.
    interleave("insertOne", {
      matches: () => true,
      during: () => create(host.cookie)
    });

    const res = await create(host.cookie);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Player already in a lobby." });
    expect(await Lobby.countDocuments({ host: host.username })).toBe(1);
  });

  it("answers 500 when the store fails for any other reason", async () => {
    await createLobby({ members: 1 });
    const host = await createUser();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Lobby.collection, "insertOne").mockRejectedValueOnce(
      Object.assign(new Error("disk full"), { code: 14 })
    );

    const res = await create(host.cookie);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Error creating lobby" });
  });
});

describe("GET /api/lobby/check reports the caller's own balance", () => {
  const check = (cookie) =>
    request.get("/api/lobby/check").set("Cookie", cookie);

  it("answers the coins and power-ups of the player who asks, not of another profile", async () => {
    const powerups = { hintBoosts: 2, addTimes: 1, doublePoints: 3 };
    const rich = await createUser({
      profile: { coins: { bought: 50 }, powerups }
    });
    await createUser({ profile: { coins: { bought: 7 } } });

    const res = await check(rich.cookie);

    expect(res.status).toBe(200);
    expect(res.body.currency).toBe(50);
    expect(res.body.powerups).toEqual(powerups);
  });

  it("answers no coins and no power-ups to an account that has no profile", async () => {
    const bare = await createUser();
    await Profile.deleteOne({ username: bare.username });

    const res = await check(bare.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ currency: 0, powerups: {} });
  });
});
