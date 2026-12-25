import { balanceOf } from "../game/wallet.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Friend from "../models/Friend.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { SEEDED_PICTURE, storedPicture } from "./helpers/pictures.js";
import {
  deliver,
  sessionEvent,
  stripeSessionsApi
} from "./helpers/stripeWebhook.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

beforeEach(() => storedPicture());

const BAN_MESSAGE =
  "Your account is banned from the game. Contact support if you think this is a mistake.";

let player;

beforeEach(async () => {
  player = await createUser({
    username: "player",
    profile: { coins: { bought: 100 } }
  });
  await createUser({ username: "target" });
  vi.spyOn(stripeSessionsApi, "create").mockResolvedValue({
    url: "https://pay.example.test/s"
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const ban = (username = player.username) =>
  User.updateOne({ username }, { gameBan: true });

// Each action a game-banned account loses, with a way to see whether it took effect.
const ACTIONS = [
  {
    name: "top up coins",
    send: (cookie) =>
      request
        .post("/api/shop/create-checkout-session")
        .set("Cookie", cookie)
        .send({ amount: 100 }),
    okStatus: 200,
    happened: async () => stripeSessionsApi.create.mock.calls.length === 1
  },
  {
    name: "buy a power-up",
    send: (cookie) =>
      request
        .post("/api/shop/buy-powerup")
        .set("Cookie", cookie)
        .send({ powerupName: "Hint Boost" }),
    okStatus: 200,
    happened: async () =>
      balanceOf(await Profile.findOne({ username: "player" }).lean()) === 60
  },
  {
    name: "submit a classic question",
    send: (cookie) =>
      request
        .post("/api/questions/request")
        .set("Cookie", cookie)
        .send({
          question: "What is a country?",
          options: ["Berlin", "France", "Madrid", "Rome"],
          correctOption: 2,
          explanation: "The rest are cities.",
          category: "Community",
          difficulty: 3
        }),
    okStatus: 201,
    happened: async () => (await ClassicQuestion.countDocuments({})) === 1
  },
  {
    name: "submit a knowledge question",
    send: (cookie) =>
      request
        .post("/api/questions/requestknowledge")
        .set("Cookie", cookie)
        .send({
          question: SEEDED_PICTURE,
          answer: "Meme123",
          difficulty: 1,
          rights: RIGHTS
        }),
    okStatus: 201,
    happened: async () => (await KnowledgeQuestion.countDocuments({})) === 1
  },
  {
    name: "report a player",
    send: (cookie) =>
      request
        .post("/api/profile/report")
        .set("Cookie", cookie)
        .send({
          reported: "target",
          source: "profile",
          reasons: ["Inappropriate Username"]
        }),
    okStatus: 200,
    happened: async () =>
      Boolean((await Profile.findOne({ username: "target" })).reports?.player)
  },
  {
    name: "send or accept a friend request",
    send: (cookie) =>
      request
        .put("/api/friends/player/add")
        .set("Cookie", cookie)
        .send({ friendUsername: "target" }),
    okStatus: 200,
    happened: async () =>
      (await Friend.countDocuments({ from: "player" })) === 1
  }
];

describe.each(ACTIONS)("$name", ({ send, okStatus, happened }) => {
  it("works for an account that is not banned", async () => {
    const res = await send(player.cookie);

    expect(res.status).toBe(okStatus);
    expect(await happened()).toBe(true);
  });

  it("is refused with the ban message for a banned account", async () => {
    await ban();

    const res = await send(player.cookie);

    expect(res.status).toBe(403);
    expect(res.body.message).toBe(BAN_MESSAGE);
    expect(await happened()).toBe(false);
  });

  it("is refused on the next request after a ban set mid-session", async () => {
    const cookie = await loginAs(request, player);
    expect((await send(cookie)).status).toBe(okStatus);

    await ban();

    expect((await send(cookie)).status).toBe(403);
  });
});

describe("a game-banned account", () => {
  beforeEach(() => ban());

  it("still signs in", async () => {
    const res = await request
      .post("/api/auth/login")
      .send({ username: player.username, password: player.password });

    expect(res.status).toBe(200);
    expect(res.body.gameBan).toBe(true);
  });

  it("still reads its own profile", async () => {
    const res = await request
      .get("/api/profile/player")
      .set("Cookie", player.cookie);

    expect(res.status).toBe(200);
  });

  it("can still remove a friend", async () => {
    await Friend.collection.insertOne({ from: "player", to: "target" });

    const res = await request
      .put("/api/friends/player/remove")
      .set("Cookie", player.cookie)
      .send({ friendUsername: "target" });

    expect(res.status).toBe(200);
  });

  it("still receives coins from a payment started before the ban", async () => {
    const res = await deliver(sessionEvent(player));

    expect(res.status).toBe(200);
    expect(
      balanceOf(await Profile.findOne({ username: "player" }).lean())
    ).toBe(200);
  });
});
