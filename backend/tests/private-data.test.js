import { beforeEach, describe, expect, it } from "vitest";
import Friend from "../models/Friend.js";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { cookieFor, createUser, fixtures } from "./helpers/users.js";

let viewer;
let target;

beforeEach(async () => {
  viewer = await createUser({
    username: "viewer",
    profile: { profilePicture: "viewer.png" }
  });
  target = await createUser({
    username: "target",
    email: "target@example.test",
    role: "admin",
    chatBan: true,
    gameBan: false,
    profile: { profilePicture: "target.png" }
  });
});

const getProfile = (cookie, username) =>
  request.get(`/api/profile/${username}`).set("Cookie", cookie);

const PRIVATE_FIELDS = ["email", "role", "verified", "chatBan", "gameBan"];

describe("GET /api/profile/:username private fields", () => {
  it("shows another player's public profile without email, role or ban flags", async () => {
    const res = await getProfile(viewer.cookie, "target");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      username: "target",
      profilePicture: "target.png"
    });
    for (const field of PRIVATE_FIELDS)
      expect(res.body).not.toHaveProperty(field);
  });

  it("shows the owner their own email, role and ban flags", async () => {
    const res = await getProfile(target.cookie, "target");

    expect(res.body).toMatchObject({
      email: "target@example.test",
      role: "admin",
      verified: true,
      chatBan: true,
      gameBan: false
    });
  });

  it.each([
    ["an admin", "admin"],
    ["a superadmin", "superadmin"]
  ])("shows %s the email, role and ban flags", async (_label, name) => {
    const res = await getProfile(fixtures[name].cookie, "target");

    expect(res.body).toMatchObject({
      email: "target@example.test",
      role: "admin",
      chatBan: true,
      gameBan: false
    });
  });
});

describe("GET /api/profile/:username of a game-banned player", () => {
  beforeEach(async () => {
    await createUser({ username: "banned", gameBan: true });
  });

  it("answers an ordinary viewer 403 with nothing else of the profile", async () => {
    const res = await getProfile(viewer.cookie, "banned");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: "User is banned" });
  });

  it("gives staff the full profile", async () => {
    const res = await getProfile(fixtures.admin.cookie, "banned");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ username: "banned", gameBan: true });
  });

  it("gives the banned player their own profile", async () => {
    const banned = await User.findOne({ username: "banned" });

    const res = await getProfile(cookieFor(banned), "banned");

    expect(res.status).toBe(200);
    expect(res.body.gameBan).toBe(true);
  });
});

describe("GET /api/profile/:username friendship flags", () => {
  const flags = async () => {
    const res = await getProfile(viewer.cookie, "target");
    const { isFriend, requestSent, requestReceived } = res.body;
    return { isFriend, requestSent, requestReceived };
  };

  it.each([
    ["no request either way", [], [false, false, false]],
    ["a request the viewer sent", [["viewer", "target"]], [false, true, false]],
    [
      "a request the viewer received",
      [["target", "viewer"]],
      [false, false, true]
    ],
    [
      "requests both ways",
      [
        ["viewer", "target"],
        ["target", "viewer"]
      ],
      [true, true, true]
    ],
    [
      "no request between them when the viewer sent one to someone else",
      [["viewer", "other"]],
      [false, false, false]
    ],
    [
      "no request between them when someone else sent one to the viewer",
      [["other", "viewer"]],
      [false, false, false]
    ]
  ])("answers %s", async (_label, rows, [isFriend, sent, received]) => {
    await Friend.insertMany(rows.map(([from, to]) => ({ from, to })));

    expect(await flags()).toEqual({
      isFriend,
      requestSent: sent,
      requestReceived: received
    });
  });

  it("answers isFriend when the viewer is beyond the first 10 mutual friends", async () => {
    const others = [];
    for (let i = 0; i < 11; i++)
      others.push((await createUser({ username: `aa${i}` })).username);
    const pairs = [...others, "viewer"].flatMap((name) => [
      { from: name, to: "target" },
      { from: "target", to: name }
    ]);
    await Friend.insertMany(pairs);

    expect((await flags()).isFriend).toBe(true);
  });
});

describe("POST /api/friends/:username/all incoming requests", () => {
  beforeEach(async () => {
    await Friend.create({ from: "viewer", to: "target" });
  });

  const all = (cookie, username, body) =>
    request
      .post(`/api/friends/${username}/all`)
      .set("Cookie", cookie)
      .send(body);

  it("refuses another player's incoming requests", async () => {
    const res = await all(viewer.cookie, "target", {
      mutual: true,
      incoming: true
    });

    expect(res.status).toBe(403);
    expect(res.body.incoming).toBeUndefined();
  });

  it("gives another player's mutual friends", async () => {
    await Friend.create({ from: "target", to: "viewer" });

    const res = await all(viewer.cookie, "target", {
      mutual: true,
      incoming: false
    });

    expect(res.status).toBe(200);
    // A friend card is the name and the picture, nothing else of the profile.
    expect(res.body.mutual).toEqual([
      { username: "viewer", profilePicture: "viewer.png" }
    ]);
  });

  it("gives the owner their incoming requests", async () => {
    const res = await all(target.cookie, "target", {
      mutual: false,
      incoming: true
    });

    expect(res.status).toBe(200);
    expect(res.body.incoming).toEqual([
      { username: "viewer", profilePicture: "viewer.png" }
    ]);
  });
});

describe("friend routes bodies and refusals", () => {
  it.each([
    ["a missing flag", { mutual: true }],
    ["a flag that is not a boolean", { mutual: true, incoming: { $ne: 1 } }],
    ["an unknown field", { mutual: true, incoming: false, extra: 1 }]
  ])("refuses /all with %s", async (_label, body) => {
    const res = await request
      .post("/api/friends/viewer/all")
      .set("Cookie", viewer.cookie)
      .send(body);

    expect(res.status).toBe(400);
  });

  it.each([
    ["add", { friendUsername: { $ne: "x" } }],
    ["add", { friendUsername: "x", extra: 1 }],
    ["remove", { friendUsername: ["x"] }],
    ["remove", {}]
  ])("refuses /%s with an invalid body", async (route, body) => {
    const res = await request
      .put(`/api/friends/viewer/${route}`)
      .set("Cookie", viewer.cookie)
      .send(body);

    expect(res.status).toBe(400);
  });

  it.each(["add", "remove"])(
    "answers 403 when %s names another player's list",
    async (route) => {
      const res = await request
        .put(`/api/friends/target/${route}`)
        .set("Cookie", viewer.cookie)
        .send({ friendUsername: "viewer" });

      expect(res.status).toBe(403);
    }
  );
});

describe("POST /api/settings/update-profile-picture response", () => {
  it("answers the new picture and nothing else of the profile", async () => {
    await request
      .post("/api/profile/report")
      .set("Cookie", viewer.cookie)
      .send({ reported: "target", source: "profile", reasons: ["Spam"] });

    const res = await request
      .post("/api/settings/update-profile-picture")
      .set("Cookie", target.cookie)
      .send({
        username: "target",
        profilePictureUrl: "https://i.imgur.com/new.png"
      });

    expect(res.status).toBe(200);
    expect(res.body.profilePicture).toBe("https://i.imgur.com/new.png");
    expect(JSON.stringify(res.body)).not.toContain("viewer");
    expect(res.body).not.toHaveProperty("user");
  });
});

describe("GET /api/lobby/public", () => {
  const publicLobbies = (query = "") =>
    request.get(`/api/lobby/public${query}`).set("Cookie", viewer.cookie);

  const insertLobby = (n) =>
    Lobby.create({
      lobbyId: `lobby-${n}`,
      host: `host${n}`,
      gameType: "versus-classic",
      status: "waiting",
      players: {
        [`host${n}`]: {
          profilePicture: `p${n}.png`,
          chatBan: true,
          ready: true
        }
      },
      gameSettings: { name: `Lobby ${n}`, publicVisible: true },
      createdAt: new Date(2026, 0, n)
    });

  it("lists players by username and picture only", async () => {
    await insertLobby(1);

    const res = await publicLobbies();

    expect(res.status).toBe(200);
    expect(res.body.lobbies).toHaveLength(1);
    expect(res.body.lobbies[0].players).toEqual({
      host1: { profilePicture: "p1.png" }
    });
  });

  it("pages the list newest first", async () => {
    for (let n = 1; n <= 3; n++) await insertLobby(n);

    const first = await publicLobbies("?limit=2");
    const second = await publicLobbies("?limit=2&page=2");

    expect(first.body.lobbies.map((l) => l.lobbyId)).toEqual([
      "lobby-3",
      "lobby-2"
    ]);
    expect(second.body.lobbies.map((l) => l.lobbyId)).toEqual(["lobby-1"]);
  });

  it.each([
    "?limit=0",
    "?limit=101",
    "?page=0",
    "?limit=x",
    "?limit=1d",
    "?page=2d"
  ])("refuses %s", async (query) => {
    expect((await publicLobbies(query)).status).toBe(400);
  });

  it.each(["?limit=10", "?limit=100", "?page=10", "?limit=1&page=1"])(
    "accepts %s",
    async (query) => {
      expect((await publicLobbies(query)).status).toBe(200);
    }
  );

  it("keeps listing when a player entry is empty", async () => {
    await insertLobby(1);
    await Lobby.updateOne(
      { lobbyId: "lobby-1" },
      { $set: { "players.ghost": null } }
    );

    const res = await publicLobbies();

    expect(res.status).toBe(200);
    expect(res.body.lobbies[0].players.host1).toEqual({
      profilePicture: "p1.png"
    });
    expect(Object.keys(res.body.lobbies[0].players)).toContain("ghost");
  });
});

describe("POST /api/lobby/approve/:lobbyId", () => {
  it("answers a non-host 403 whether or not the named player sits in another lobby", async () => {
    const lobby = await createLobby({ members: 1 });
    const other = await createLobby({ members: 1 });
    const outsider = await createUser();

    const [inOther, nowhere] = await Promise.all(
      [other.host.username, "nobodyhere"].map((usernameToApprove) =>
        request
          .post(`/api/lobby/approve/${lobby.lobbyId}`)
          .set("Cookie", outsider.cookie)
          .send({ usernameToApprove })
      )
    );

    expect([inOther.status, nowhere.status]).toEqual([403, 403]);
    expect(inOther.body).toEqual(nowhere.body);
  });

  it("gives the host one answer for every name that has not asked to join", async () => {
    const lobby = await createLobby({ members: 1 });
    const other = await createLobby({ members: 1 });

    const replies = [];
    for (const usernameToApprove of [other.host.username, "nobodyhere"]) {
      const { status, body } = await request
        .post(`/api/lobby/approve/${lobby.lobbyId}`)
        .set("Cookie", lobby.host.cookie)
        .send({ usernameToApprove });
      replies.push({ status, body });
    }

    const refused = {
      status: 403,
      body: { message: "Unauthorized or invalid request." }
    };
    expect(replies).toEqual([refused, refused]);
  });
});
