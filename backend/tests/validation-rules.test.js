import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import User from "../models/User.js";
import { isPathSafe, schemas } from "../utils/validate.js";
import { mail } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, createUser, fixtures } from "./helpers/users.js";

const classicQuestion = (category, extra = {}) => ({
  question: `${category} question?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category,
  difficulty: 1,
  ...extra
});

const post = (path, cookie, body) =>
  request.post(path).set("Cookie", cookie).send(body);

const settingsWith = (categories) => ({
  gameSettings: {
    name: "Test lobby",
    numQuestions: 3,
    timePerQuestion: 30,
    difficulty: 3,
    categories,
    publicVisible: false
  }
});

beforeEach(async () => {
  await ClassicQuestion.create(classicQuestion("General", { approved: true }));
});

describe("categories a host can pick", () => {
  async function hostWithLobby() {
    const host = await createUser();
    const created = await post("/api/lobby/create", host.cookie, {
      gameType: "solo-classic"
    });
    return { host, created };
  }

  it("accepts the category of a question that has no approved field", async () => {
    await ClassicQuestion.create(classicQuestion("Legacy"));
    const { host, created } = await hostWithLobby();

    const res = await post(
      `/api/lobby/updateSettings/${created.body.lobbyId}`,
      host.cookie,
      settingsWith(["Legacy"])
    );

    expect(res.status).toBe(200);
    expect(created.body.categories).toContain("Legacy");
  });

  it("neither lists nor accepts a category that only a pending question has", async () => {
    await ClassicQuestion.create(
      classicQuestion("Pending", { approved: false })
    );
    const { host, created } = await hostWithLobby();

    const checked = await request
      .get("/api/lobby/check")
      .set("Cookie", host.cookie);
    const res = await post(
      `/api/lobby/updateSettings/${created.body.lobbyId}`,
      host.cookie,
      settingsWith(["Pending"])
    );

    expect(created.body.categories).toEqual(["General"]);
    expect(checked.body.categories).toEqual(["General"]);
    expect(res.status).toBe(400);
  });
});

describe("usernames that name an existing user", () => {
  async function versusLobby() {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    return { lobby, before: await lobby.document() };
  }

  it.each(["player6.profilePicture", "$a", "a\u0000b", "x".repeat(33)])(
    "refuses to approve %j and leaves the lobby unchanged",
    async (usernameToApprove) => {
      const { lobby, before } = await versusLobby();

      const res = await post(
        `/api/lobby/approve/${lobby.lobbyId}`,
        lobby.host.cookie,
        { usernameToApprove }
      );

      expect(res.status).toBe(400);
      expect(await lobby.document()).toEqual(before);
    }
  );

  it("refuses to kick a dotted name and leaves the lobby unchanged", async () => {
    const { lobby, before } = await versusLobby();

    const res = await post(
      `/api/lobby/kick/${lobby.lobbyId}`,
      lobby.host.cookie,
      { usernameToKick: `${lobby.players[1].username}.chatBan` }
    );

    expect(res.status).toBe(400);
    expect(await lobby.document()).toEqual(before);
  });

  it("still kicks a member", async () => {
    const { lobby } = await versusLobby();
    const res = await post(
      `/api/lobby/kick/${lobby.lobbyId}`,
      lobby.host.cookie,
      { usernameToKick: lobby.players[1].username, isRejection: false }
    );
    expect(res.status).toBe(200);
  });

  it("tells a non-host the host error, not whether the user is in another lobby", async () => {
    const { lobby } = await versusLobby();
    const busy = await createLobby({ type: "solo-classic", members: 1 });
    const outsider = await createUser();

    const res = await post(
      `/api/lobby/approve/${lobby.lobbyId}`,
      outsider.cookie,
      {
        usernameToApprove: busy.players[0].username
      }
    );

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("Unauthorized or invalid request.");
  });

  it("refuses a change-email username that is a field path", async () => {
    const res = await post(
      "/api/settings/change-email",
      fixtures.basic.cookie,
      {
        username: "basic.role",
        newEmail: "fine@example.com",
        currentPassword: DEFAULT_PASSWORD
      }
    );
    expect(res.status).toBe(400);
  });
});

describe("contact form", () => {
  it("sends the inquiry to the admin address when no username is given", async () => {
    const res = await request.post("/api/settings/contact").send({
      name: "Pat",
      email: "pat@example.com",
      subject: "Hi",
      message: "Hello"
    });

    expect(res.status).toBe(200);
    expect(mail.sent.map((message) => message.to)).toEqual([
      "therizzquiz@gmail.com"
    ]);
  });
});

describe("reserved usernames", () => {
  it.each(["toLocaleString", "isPrototypeOf", "SYSTEM"])(
    "rejects %s at signup",
    async (username) => {
      const res = await request.post("/api/auth/register").send({
        email: "new@example.test",
        username,
        password: "Testpass1234"
      });
      expect(res.status).toBe(400);
      expect(await User.countDocuments({ username })).toBe(0);
    }
  );
});

describe("email grammar", () => {
  it.each(["o%brien@example.com", "a&b@example.com", "first.last@example.com"])(
    "accepts %s at signup",
    async (email) => {
      const res = await request.post("/api/auth/register").send({
        email,
        username: "newplayer",
        password: "Testpass1234"
      });
      expect(res.status).toBe(201);
    }
  );

  it.each(["o%brien@example.com", "a&b@example.com"])(
    "accepts %s as a new email",
    async (newEmail) => {
      const res = await post(
        "/api/settings/change-email",
        fixtures.basic.cookie,
        {
          username: fixtures.basic.username,
          newEmail,
          currentPassword: DEFAULT_PASSWORD
        }
      );
      expect(res.status).toBe(200);
    }
  );
});

describe("email domain", () => {
  it.each(["a@b", "a.b@c", "user@localhost", "user@.com", "user@example."])(
    "refuses %s at signup",
    async (email) => {
      const res = await request.post("/api/auth/register").send({
        email,
        username: "newplayer",
        password: "Testpass1234"
      });
      expect(res.status).toBe(400);
      expect(await User.countDocuments({ username: "newplayer" })).toBe(0);
    }
  );

  it.each(["a@b", "user@localhost"])(
    "refuses %s as a new email",
    async (newEmail) => {
      const res = await post(
        "/api/settings/change-email",
        fixtures.basic.cookie,
        {
          username: fixtures.basic.username,
          newEmail,
          currentPassword: DEFAULT_PASSWORD
        }
      );
      expect(res.status).toBe(400);
      expect(mail.sent).toHaveLength(0);
    }
  );
});

describe("top-up amounts", () => {
  it.each([100, 500, 1000])("accepts %i coins", (amount) => {
    expect(schemas.checkout.safeParse({ amount }).success).toBe(true);
  });

  it.each([0, 250, "100", "constructor"])("rejects %j coins", (amount) => {
    expect(schemas.checkout.safeParse({ amount }).success).toBe(false);
  });
});

describe("profile search", () => {
  const search = (query) =>
    request
      .get("/api/profile/search-profiles")
      .set("Cookie", fixtures.basic.cookie)
      .query({ query });

  it("treats the text as plain text", async () => {
    await createUser({ username: "playerxdot" });
    expect((await search("(")).status).toBe(200);
    expect((await search("(")).body).toEqual([]);
    expect((await search("player.dot")).body).toEqual([]);
    expect((await search("playerxd")).body).toHaveLength(1);
  });

  it("matches the start of a username only", async () => {
    await createUser({ username: "playerxdot" });

    expect((await search("xdot")).body).toEqual([]);
    expect((await search("layer")).body).toEqual([]);
    expect((await search("PLAYER")).body).toHaveLength(1);
  });

  it("rejects an oversized query", async () => {
    expect((await search("a".repeat(101))).status).toBe(400);
  });
});

describe("path-safe category allow-list", () => {
  it.each(["General", "Cash$Money"])("accepts %j", (name) => {
    expect(isPathSafe(name)).toBe(true);
  });

  it.each(["", "Math.correct", "a\u0000b", "$ne"])("rejects %j", (name) => {
    expect(isPathSafe(name)).toBe(false);
  });
});
