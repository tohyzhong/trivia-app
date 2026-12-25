import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import AnswerName from "../models/AnswerName.js";
import AnswerTally from "../models/AnswerTally.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, guestSession } from "./helpers/users.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const as = (guest) => ({ Cookie: guest.cookie });
const createFor = (guest, gameType) => {
  const mount = gameType.includes("knowledge") ? "knowledgelobby" : "lobby";
  return request.post(`/api/${mount}/create`).set(as(guest)).send({ gameType });
};

describe("starting a guest session", () => {
  it("answers a name and an end two hours away, and stores no account", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-01T00:00:00.000Z"));

    const res = await request.post("/api/auth/guest");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      username: expect.stringMatching(/^Guest-[A-Z2-7]{8}$/),
      guest: true,
      expiresAt: "2030-01-01T02:00:00.000Z"
    });
    const [cookie] = res.headers["set-cookie"];
    expect(cookie).toMatch(/^token=.+; Max-Age=7200;.*HttpOnly/);
    expect(await User.exists({ username: res.body.username })).toBeNull();
  });

  it("is refused to a signed-in player, whose cookie stays", async () => {
    const { cookie } = await createUser();

    const res = await request.post("/api/auth/guest").set("Cookie", cookie);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "You are already signed in." });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("is given to a visitor whose account session has ended", async () => {
    const { user, cookie } = await createUser();
    await User.deleteOne({ _id: user._id });

    const res = await request.post("/api/auth/guest").set("Cookie", cookie);

    expect(res.status).toBe(200);
  });

  const bytes = (...values) => Buffer.from(values);

  it("spells the name from random bytes in base32", async () => {
    vi.spyOn(crypto, "randomBytes").mockImplementationOnce(() =>
      bytes(0, 1, 25, 26, 31, 32, 63, 255)
    );

    const res = await request.post("/api/auth/guest");

    expect(res.body.username).toBe("Guest-ABZ27A77");
  });

  it("draws again when a live lobby already has the name as host", async () => {
    await Lobby.collection.insertOne({
      lobbyId: "taken",
      host: "Guest-AAAAAAAA"
    });
    vi.spyOn(crypto, "randomBytes")
      .mockImplementationOnce(() => Buffer.alloc(8, 0))
      .mockImplementationOnce(() => Buffer.alloc(8, 1));

    const res = await request.post("/api/auth/guest");

    expect(res.body.username).toBe("Guest-BBBBBBBB");
  });

  it("draws again when the name spells a profanity", async () => {
    vi.spyOn(crypto, "randomBytes")
      .mockImplementationOnce(() => bytes(5, 20, 2, 10, 0, 0, 0, 0))
      .mockImplementationOnce(() => Buffer.alloc(8, 1));

    const res = await request.post("/api/auth/guest");

    expect(res.body.username).toBe("Guest-BBBBBBBB");
  });

  it("gives out no session when the name cannot be checked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Lobby, "exists").mockRejectedValueOnce(new Error("db down"));

    const res = await request.post("/api/auth/guest");

    expect(res.status).toBe(500);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("says who the guest is", async () => {
    const guest = await guestSession(request);

    const res = await request.get("/api/auth/me").set(as(guest));

    expect(res.body).toEqual({
      username: guest.username,
      guest: true,
      verified: true,
      role: "guest",
      email: null
    });
  });

  it("ends two hours after it started, however much it is used", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const startedAt = new Date("2030-01-01T00:00:00.000Z");
    vi.setSystemTime(startedAt);
    const guest = await guestSession(request);
    const minutesIn = (minutes) =>
      vi.setSystemTime(new Date(startedAt.getTime() + minutes * 60_000));

    minutesIn(119);
    const late = await request.get("/api/lobby/check").set(as(guest));
    minutesIn(121);
    const over = await request.get("/api/lobby/check").set(as(guest));
    const me = await request.get("/api/auth/me").set(as(guest));

    expect([late.status, over.status, me.status]).toEqual([200, 401, 401]);
    expect(
      late.headers["set-cookie"]?.some((c) => c.startsWith("token="))
    ).toBeFalsy();
  });

  it("is refused a sixth time within an hour from one address", async () => {
    for (let i = 0; i < 5; i++) await guestSession(request);

    const sixth = await request.post("/api/auth/guest");

    expect(sixth.status).toBe(429);
    expect(Number(sixth.headers["retry-after"])).toBeGreaterThan(0);
  });

  it.each(["Guest-1234", "guest-abcd", "GUEST-XYZ"])(
    "keeps the name %s from being signed up",
    async (username) => {
      const res = await request.post("/api/auth/register").send({
        username,
        email: "someone@example.test",
        password: "Password1234!x"
      });

      expect(res.status).toBe(400);
      expect(await User.exists({ username })).toBeNull();
    }
  );
});

describe("a guest lobby", () => {
  it.each(["solo-classic", "solo-knowledge"])(
    "is created for %s with the default picture and nothing to spend",
    async (gameType) => {
      await createLobby({ type: gameType, members: 1 });
      const guest = await guestSession(request);

      const res = await createFor(guest, gameType);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ currency: 0, powerups: {} });
      const lobby = await Lobby.findOne({ host: guest.username }).lean();
      expect(lobby.guest).toBe(true);
      expect(lobby.players[guest.username].profilePicture).toBe("");
    }
  );

  it.each([
    "coop-classic",
    "versus-classic",
    "coop-knowledge",
    "versus-knowledge"
  ])("is refused for %s", async (gameType) => {
    const guest = await guestSession(request);

    const res = await createFor(guest, gameType);

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/account/i);
    expect(await Lobby.exists({ host: guest.username })).toBeNull();
  });

  it("does not count a create refused as invalid against the allowance", async () => {
    await createLobby({ type: "solo-classic", members: 1 });
    const guest = await guestSession(request);
    // 20 an hour, scaled down to 1.
    vi.stubEnv("RATE_LIMIT_FACTOR", "0.05");

    const invalid = await createFor(guest, "solo-chess");
    const valid = await createFor(guest, "solo-classic");

    expect([invalid.status, valid.status]).toEqual([400, 201]);
  });

  it("is refused a twenty-first time within an hour from one address", async () => {
    await createLobby({ type: "solo-classic", members: 1 });
    const guest = await guestSession(request);
    const leave = (lobbyId) =>
      request.post(`/api/lobby/leave/${lobbyId}`).set(as(guest)).send({});

    const first = await createFor(guest, "solo-classic");
    // A create that makes no lobby does not use up the allowance.
    for (let i = 0; i < 25; i++) {
      expect((await createFor(guest, "solo-classic")).status).toBe(409);
    }
    await leave(first.body.lobbyId);
    for (let i = 1; i < 20; i++) {
      const res = await createFor(guest, "solo-classic");
      expect(res.status).toBe(201);
      await leave(res.body.lobbyId);
    }

    const over = await createFor(guest, "solo-classic");
    const other = await createFor(
      await guestSession(request),
      "solo-knowledge"
    );

    expect([over.status, other.status]).toEqual([429, 429]);
  });

  it("does not count an account's lobbies against the guest allowance", async () => {
    await createLobby({ type: "solo-classic", members: 1 });
    const { cookie } = await createUser();
    const account = { cookie };
    for (let i = 0; i < 21; i++) {
      const res = await createFor(account, "solo-classic");
      expect(res.status).toBe(201);
      await request
        .post(`/api/lobby/leave/${res.body.lobbyId}`)
        .set(as(account))
        .send({});
    }
  });
});

describe("Community settings", () => {
  it.each([
    ["lobby", "solo-classic", { categories: ["Community"] }],
    ["knowledgelobby", "solo-knowledge", { community: true }]
  ])(
    "on /api/%s are saved for an account and refused for a guest",
    async (mount, type, community) => {
      const save = async (lobby) => {
        const { gameSettings } = await lobby.document();
        return request
          .post(`/api/${mount}/updateSettings/${lobby.lobbyId}`)
          .set(as(lobby.host))
          .send({ gameSettings: { ...gameSettings, ...community } });
      };
      const guest = await createLobby({ type, members: 1, guest: true });
      const account = await createLobby({ type, members: 1 });
      const { gameSettings } = await guest.document();

      const refused = await save(guest);
      const saved = await save(account);

      expect(refused.status).toBe(400);
      expect(refused.body).toEqual({
        message: "Community mode needs an account."
      });
      expect((await guest.document()).gameSettings).toEqual(gameSettings);
      expect(saved.status).toBe(200);
    }
  );
});

describe("answer search by guests", () => {
  it("counts every guest of one address together", async () => {
    const first = await guestSession(request);
    const second = await guestSession(request);
    const account = await createUser();
    // 120 a minute, scaled down to 6.
    vi.stubEnv("RATE_LIMIT_FACTOR", "0.05");
    const search = (who) =>
      request.get("/api/knowledgelobby/search?q=do").set(as(who));

    for (let i = 0; i < 6; i++) {
      expect((await search(first)).status).toBe(200);
    }
    const seventh = await search(second);
    const signedIn = await search(account);

    expect([seventh.status, signedIn.status]).toEqual([429, 200]);
  });
});

const ROUNDS = 3;

// Every round: answer, lock in (which closes a solo round) and move on.
async function playMatch(lobby, answer) {
  await lobby.start();
  for (let round = 1; round <= ROUNDS; round++) {
    await lobby.submit(lobby.host, await answer(lobby));
    await lobby.lock(lobby.host);
    await lobby.advance(lobby.host);
  }
}

const statsAnswered = async (Model) =>
  (await Model.find().lean()).reduce(
    (sum, question) => sum + (question.stats?.answered ?? 0),
    0
  );

const tallyCount = async () =>
  (await AnswerTally.find().lean()).reduce((sum, row) => sum + row.count, 0);

describe("a guest match", () => {
  it.each([
    ["solo-classic", (lobby) => lobby.correctOption(), ROUNDS],
    ["solo-knowledge", () => "Doge", 0]
  ])(
    "ends a %s match with results, no coins and nothing kept",
    async (type, answer, right) => {
      const profiles = await Profile.countDocuments();
      const lobby = await createLobby({ type, members: 1, guest: true });
      const { username } = lobby.host;

      await playMatch(lobby, answer);

      const stored = await lobby.document();
      expect(stored.status).toBe("waiting");
      expect(stored.gameState.lastMatch[username]).toMatchObject({
        accuracy: { correct: right, played: ROUNDS },
        coins: 0
      });
      expect(await Profile.countDocuments()).toBe(profiles);
      expect(
        socketFake.emitted.filter(({ event }) => event === "updateCurrency")
      ).toEqual([]);
    }
  );

  it("leaves a profile that bears the guest's name untouched", async () => {
    const lobby = await createLobby({
      type: "solo-classic",
      members: 1,
      guest: true
    });
    const { username } = lobby.host;
    await Profile.create({ username, coins: { bought: 5 } });
    const profile = await Profile.findOne({ username }).lean();

    await playMatch(lobby, () => lobby.correctOption());

    expect(await Profile.findOne({ username }).lean()).toEqual(profile);
  });

  // The statistics are written after the reply, so the account match that follows the guest's
  // shows when they have landed.
  it.each([
    ["solo-classic", ClassicQuestion, () => 1],
    ["solo-knowledge", KnowledgeQuestion, () => "Doge"]
  ])(
    "leaves the %s question statistics and answer tally to accounts",
    async (type, Model, answer) => {
      await AnswerName.create({ name: "Doge", norm: "doge", count: 1 });
      const guest = await createLobby({ type, members: 1, guest: true });
      await playMatch(guest, answer);
      const account = await createLobby({ type, members: 1 });

      await playMatch(account, answer);

      const tallied = type === "solo-knowledge" ? ROUNDS : 0;
      await vi.waitFor(async () => {
        expect(await statsAnswered(Model)).toBe(ROUNDS);
        expect(await tallyCount()).toBe(tallied);
      });
    }
  );
});
