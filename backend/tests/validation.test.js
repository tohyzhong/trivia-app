import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { escapeRegex, validate, schemas } from "../utils/validate.js";
import { mail } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const classicQuestion = (category = "General", n = 1) => ({
  question: `Question ${n}?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category,
  difficulty: 1,
  approved: true
});

const post = (path, cookie, body) =>
  request.post(path).set("Cookie", cookie).send(body);

beforeEach(async () => {
  await ClassicQuestion.create(classicQuestion());
});

describe("lobby creation", () => {
  it.each([
    ["a prototype key", "__proto__-classic"],
    ["an unknown type", "solo-bogus"],
    ["a number", 7],
    ["nothing", undefined],
    ["a knowledge type", "solo-knowledge"]
  ])(
    "rejects %s on the classic route and stores no lobby",
    async (_n, gameType) => {
      const user = await createUser();

      const res = await post("/api/lobby/create", user.cookie, { gameType });

      expect(res.status).toBe(400);
      expect(await Lobby.countDocuments()).toBe(0);
    }
  );

  it("rejects a classic type on the knowledge route", async () => {
    const user = await createUser();
    const res = await post("/api/knowledgelobby/create", user.cookie, {
      gameType: "solo-classic"
    });
    expect(res.status).toBe(400);
  });

  it.each([
    ["/api/lobby/create", "solo-classic"],
    ["/api/lobby/create", "coop-classic"],
    ["/api/lobby/create", "versus-classic"],
    ["/api/knowledgelobby/create", "solo-knowledge"],
    ["/api/knowledgelobby/create", "coop-knowledge"],
    ["/api/knowledgelobby/create", "versus-knowledge"]
  ])("creates a %s lobby of type %s", async (path, gameType) => {
    const user = await createUser();
    const res = await post(path, user.cookie, {
      gameType,
      player: user.username
    });
    expect(res.status).toBe(201);
  });

  it("rejects fields the schema does not know", async () => {
    const user = await createUser();
    const res = await post("/api/lobby/create", user.cookie, {
      gameType: "solo-classic",
      isAdmin: true
    });
    expect(res.status).toBe(400);
  });
});

describe("lobby settings category allow-list", () => {
  it("rejects a category no approved question has", async () => {
    const user = await createUser();
    const created = await post("/api/lobby/create", user.cookie, {
      gameType: "solo-classic"
    });

    const res = await post(
      `/api/lobby/updateSettings/${created.body.lobbyId}`,
      user.cookie,
      {
        gameSettings: {
          name: "Test lobby",
          numQuestions: 3,
          timePerQuestion: 30,
          difficulty: 3,
          categories: ["Nonexistent"],
          publicVisible: false
        }
      }
    );

    expect(res.status).toBe(400);
  });
});

describe("identity from the session", () => {
  it("approves with the lobby's own game type, whatever the body says", async () => {
    const host = await createUser();
    const guest = await createUser();
    const created = await post("/api/lobby/create", host.cookie, {
      gameType: "versus-classic"
    });
    const { lobbyId } = created.body;
    await post(`/api/lobby/requestjoin/${lobbyId}`, guest.cookie, {});

    const res = await post(`/api/lobby/approve/${lobbyId}`, host.cookie, {
      usernameToApprove: guest.username,
      gameType: "versus-knowledge"
    });

    expect(res.status).toBe(200);
    const lobby = await Lobby.collection.findOne({ lobbyId });
    expect(lobby.gameState.playerStates[guest.username].selectedOption).toBe(0);
  });

  it("leaves as the caller and ignores a player named in the body", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [host, guest] = lobby.players;

    const res = await post(`/api/lobby/leave/${lobby.lobbyId}`, guest.cookie, {
      player: host.username
    });

    expect(res.status).toBe(200);
    const players = (await lobby.document()).players;
    expect(Object.keys(players)).toEqual([host.username]);
  });

  it("disconnects the caller when the body names nobody", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const res = await post(
      `/api/lobby/disconnect/${lobby.lobbyId}`,
      lobby.players[0].cookie,
      {}
    );
    expect(res.status).toBe(200);
  });
});

describe("shop", () => {
  it.each(["constructor", "toString", "Hint boost", 3])(
    "rejects power-up %s without charging",
    async (powerupName) => {
      const user = await createUser({ profile: { currency: 100 } });

      const res = await post("/api/shop/buy-powerup", user.cookie, {
        powerupName
      });

      expect(res.status).toBe(400);
      expect(
        (await Profile.findOne({ username: user.username })).currency
      ).toBe(100);
    }
  );

  it.each(["constructor", 250, "100"])(
    "rejects top-up amount %s before any checkout session",
    async (amount) => {
      const user = await createUser();
      const res = await post("/api/shop/create-checkout-session", user.cookie, {
        amount
      });
      expect(res.status).toBe(400);
    }
  );

  it("sells a known power-up for 40 coins", async () => {
    const user = await createUser({ profile: { currency: 100 } });
    const res = await post("/api/shop/buy-powerup", user.cookie, {
      powerupName: "Add Time"
    });
    expect(res.status).toBe(200);
    expect(res.body.currency).toBe(60);
  });
});

describe("signup", () => {
  const register = (body) =>
    request.post("/api/auth/register").send({
      email: "new@example.test",
      username: "newplayer",
      password: "Testpass1",
      ...body
    });

  it.each([
    "constructor",
    "Constructor",
    "prototype",
    "toString",
    "valueOf",
    "hasOwnProperty",
    "system"
  ])("rejects the reserved username %s", async (username) => {
    const res = await register({ username });
    expect(res.status).toBe(400);
    expect(await User.countDocuments({ username })).toBe(0);
  });

  it("answers every broken rule with its message", async () => {
    const res = await register({ username: "ab", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.msg)).toEqual([
      "Username must be between 5 to 16 characters long",
      "Password must be at least 8 characters long.",
      "Password must contain at least one uppercase letter.",
      "Password must contain at least one number."
    ]);
  });

  it("rejects a password sent as a list", async () => {
    const res = await register({ password: ["Testpass1"] });
    expect(res.status).toBe(400);
  });

  it("rejects a malformed email", async () => {
    const res = await register({ email: "not-an-email" });
    expect(res.body.errors[0].msg).toBe(
      "Please provide a valid email address."
    );
  });

  it("registers a valid user", async () => {
    expect((await register({})).status).toBe(201);
  });
});

describe("settings and contact forms", () => {
  it("rejects a malformed new email and sends nothing", async () => {
    const res = await post(
      "/api/settings/change-email",
      fixtures.basic.cookie,
      {
        username: fixtures.basic.username,
        newEmail: "nope"
      }
    );
    expect(res.status).toBe(400);
    expect(res.body.errors[0].msg).toBe("Invalid email format.");
    expect(mail.sent).toHaveLength(0);
  });

  it("rejects a malformed contact email and sends nothing", async () => {
    const res = await request.post("/api/settings/contact").send({
      name: "Pat",
      username: "",
      email: "nope",
      subject: "Hi",
      message: "Hello"
    });
    expect(res.status).toBe(400);
    expect(mail.sent).toHaveLength(0);
  });

  it("rejects a weak reset password", async () => {
    const res = await request
      .post("/api/auth/resetpassword")
      .send({ token: "t", password: "weak" });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].msg).toBe(
      "Password must be at least 8 characters long."
    );
  });
});

describe("search text", () => {
  it("treats the answer-search query as plain text", async () => {
    await KnowledgeQuestion.create({
      question: "meme1.jpg",
      correctOption: "Meme 1",
      difficulty: 1,
      approved: true
    });
    const search = (query) =>
      request
        .get("/api/knowledgelobby/search-inputs")
        .set("Cookie", fixtures.basic.cookie)
        .query({ query });

    expect((await search("(")).status).toBe(200);
    expect((await search(".")).body).toEqual([]);
    expect((await search("meme")).body).toEqual([{ correctOption: "Meme 1" }]);
  });

  it("treats the admin search text as plain text", async () => {
    const res = await request
      .get("/api/questions/search-classic")
      .set("Cookie", fixtures.admin.cookie)
      .query({ searchQuery: "(" });
    expect(res.status).toBe(200);
  });

  it("rejects a repeated or oversized query", async () => {
    const get = (query) =>
      request
        .get("/api/knowledgelobby/search-inputs")
        .set("Cookie", fixtures.basic.cookie)
        .query(query);

    expect((await get("query=a&query=b")).status).toBe(400);
    expect((await get({ query: "a".repeat(101) })).status).toBe(400);
  });
});

describe("validate middleware", () => {
  const run = (req, schemas) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    validate(schemas)(req, res, next);
    return { res, next };
  };

  it("checks params and passes a valid request on", () => {
    const params = schemas.sessionPlayer;
    expect(
      run({ params: { player: "a" } }, { params }).next
    ).toHaveBeenCalled();
    const bad = run({ params: { other: 1 } }, { params });
    expect(bad.res.status).toHaveBeenCalledWith(400);
    expect(bad.next).not.toHaveBeenCalled();
  });

  it("treats a missing body as an empty object", () => {
    const { res } = run({}, { body: schemas.approve });
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("escapeRegex", () => {
  it("puts a backslash before every regular-expression special character", () => {
    expect(escapeRegex(".*+?^${}()|[]\\")).toBe(
      "\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\"
    );
  });
});
