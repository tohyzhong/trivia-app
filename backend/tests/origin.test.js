import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dayOf, ensurePuzzle } from "../game/daily.js";
import Prompt from "../models/Prompt.js";
import { apiRouters } from "../server.js";
import { poolQuestion } from "./helpers/daily.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { png, storedPicture } from "./helpers/pictures.js";
import { PAGE_ORIGIN, request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, fixtures } from "./helpers/users.js";

const FOREIGN = "https://evil.example";
const login = { username: fixtures.basic.username, password: DEFAULT_PASSWORD };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("writes from a page the API does not serve", () => {
  it.each(["post", "put", "patch", "delete"])(
    "refuses a %s with a foreign Origin, before the route runs",
    async (method) => {
      const res = await request[method]("/api/auth/login")
        .set("Origin", FOREIGN)
        .send(login);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: expect.any(String) });
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
  );

  it("refuses a write from the origin of the cron service like any other foreign origin", async () => {
    const res = await request
      .post("/api/auth/login")
      .set("Origin", "https://console.cron-job.org")
      .send(login);

    expect(res.status).toBe(403);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it.each([
    ["no Origin", (req) => req.unset("Origin")],
    ["the Origin of a sandboxed page", (req) => req.set("Origin", "null")],
    [
      "an Origin that only starts like the page's",
      (req) => req.set("Origin", `${PAGE_ORIGIN}.evil.example`)
    ]
  ])("refuses a login with %s", async (_name, setOrigin) => {
    const res = await setOrigin(request.post("/api/auth/login")).send(login);

    expect(res.status).toBe(403);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("lets the page's own Origin write", async () => {
    const res = await request
      .post("/api/auth/login")
      .set("Origin", PAGE_ORIGIN)
      .send(login);

    expect(res.status).toBe(200);
    expect(res.headers["set-cookie"]).toBeDefined();
  });

  it("does not gate a read, whatever its Origin", async () => {
    const ping = () =>
      request.get("/api/auth/me").set("Cookie", fixtures.basic.cookie);
    const withForeign = await ping().set("Origin", FOREIGN);
    const withNone = await ping().unset("Origin");

    expect([withForeign.status, withNone.status]).toEqual([200, 200]);
  });

  it("answers a foreign Origin's read without the CORS headers and without an error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request
      .get("/api/auth/me")
      .set("Cookie", fixtures.basic.cookie)
      .set("Origin", FOREIGN);

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("the body of a write", () => {
  it.each([
    ["a form", "application/x-www-form-urlencoded", "username=a&password=b"],
    ["plain text", "text/plain", "hello"]
  ])("is refused with 415 when it is %s", async (_name, type, body) => {
    const res = await request
      .post("/api/auth/login")
      .set("Content-Type", type)
      .send(body);

    expect(res.status).toBe(415);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it.each(["put", "delete"])(
    "is refused with 415 on a %s too",
    async (method) => {
      const res = await request[method]("/api/auth/login")
        .set("Content-Type", "application/x-www-form-urlencoded")
        .send("a=b");

      expect(res.status).toBe(415);
    }
  );

  it("is refused with 415 when it arrives with no type", async () => {
    const res = await request
      .post("/api/auth/login")
      .send("username=a")
      .unset("Content-Type");

    expect(res.status).toBe(415);
  });

  it("is answered 403 first when the Origin is foreign too", async () => {
    const res = await request
      .post("/api/auth/login")
      .set("Origin", FOREIGN)
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send("a=b");

    expect(res.status).toBe(403);
  });

  it("may be JSON with a charset, or absent", async () => {
    const json = await request
      .post("/api/auth/login")
      .set("Content-Type", "application/json; charset=utf-8")
      .send(JSON.stringify(login));
    const absent = await request.post("/api/auth/logout");

    expect([json.status, absent.status]).toEqual([200, 200]);
  });
});

describe("a picture upload", () => {
  const upload = (kind, type, bytes = png(9, 9)) =>
    request
      .post(`/api/pictures/${kind}`)
      .set("Cookie", fixtures.basic.cookie)
      .set("Content-Type", type)
      .send(bytes);

  it.each(["profile", "question", "profile/", "PROFILE", "Question/"])(
    "may send an image body to %s",
    async (kind) => {
      expect((await upload(kind, "image/png")).status).toBe(201);
    }
  );

  it("is refused from a foreign Origin", async () => {
    const res = await upload("profile", "image/png").set("Origin", FOREIGN);

    expect(res.status).toBe(403);
  });

  it("is refused when its body is a form", async () => {
    const res = await upload(
      "profile",
      "application/x-www-form-urlencoded",
      "a=b"
    );

    expect(res.status).toBe(415);
  });

  it.each([
    ["post", "/api/auth/logout"],
    ["post", "/api/pictures/profiles"],
    ["post", "/api/pictures/profile/x"],
    ["post", "/api/x/api/pictures/profile"],
    ["put", "/api/pictures/profile"]
  ])(
    "does not open other requests to image bodies (%s %s)",
    async (method, path) => {
      const res = await request[method](path)
        .set("Cookie", fixtures.basic.cookie)
        .set("Content-Type", "image/png")
        .send(png(9, 9));

      expect(res.status).toBe(415);
    }
  );
});

describe("the payment provider's webhook", () => {
  it.each([
    ["JSON", "/api/shop/webhook", "application/json"],
    [
      "a form-typed body",
      "/api/shop/webhook",
      "application/x-www-form-urlencoded"
    ],
    ["a trailing slash", "/api/shop/webhook/", "application/json"]
  ])(
    "reaches its signature check without an Origin, with %s",
    async (_name, path, type) => {
      vi.spyOn(console, "error").mockImplementation(() => {});

      const res = await request
        .post(path)
        .unset("Origin")
        .set("Content-Type", type)
        .send("{}");

      expect(res.status).toBe(400);
      expect(res.text).toBe("Invalid webhook signature.");
    }
  );
});

// A GET route that changes stored data lets a foreign page write with a plain link, which no Origin
// check sees. The proof is dynamic: every GET route the routers declare is called, as a player in a
// running lobby and as a superadmin, against a database holding a lobby, and no collection may
// differ afterwards. A positive control shows the comparison does notice a write.
// shortcut: the proof covers database writes only (not mail, Stripe or socket events) and reads
// routes declared with `router.get`, not `router.all` or `router.use`; widen it if one is added.

// The query that gets a route past its schema to the handler; a route not listed takes none. A new
// route with a strict schema answers 400 to no query, which the test below fails on.
const QUERY = {
  "/api/knowledgelobby/search": "?q=ab",
  "/api/lobby/public": "?page=1&limit=5",
  "/api/profile/search-profiles": "?query=a",
  "/api/leaderboard/stats": "?gameFormat=classic&mode=overall&category=General",
  "/api/questions/search-:type": "?searchQuery=a",
  "/api/questions/fetch-:type": "?page=1",
  "/api/admin/corpus/signals": "?type=unplayed&format=classic"
};

function declaredGetPaths() {
  const paths = [];
  for (const [mount, router] of Object.entries(apiRouters))
    for (const layer of router.stack)
      if (layer.route?.methods.get)
        paths.push(`/api${mount}${layer.route.path}`);
  return paths;
}

async function snapshot() {
  const state = {};
  for (const [name, collection] of Object.entries(
    mongoose.connection.collections
  ))
    state[name] = JSON.stringify(await collection.find({}).toArray());
  return state;
}

describe("GET routes", () => {
  it("find the declared routes, so the walk below is not empty", () => {
    const paths = declaredGetPaths();

    expect(paths).toEqual(
      expect.arrayContaining([
        "/api/auth/me",
        "/api/lobby/check",
        "/api/profile/matchhistory/:username",
        "/api/profile/:username",
        "/api/leaderboard/categories"
      ])
    );
  });

  it("write nothing", async () => {
    // Noon of the day under way, so that the walk cannot cross midnight and no session has run out.
    const today = dayOf(Date.now());
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${today}T12:00:00.000Z`));
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [player] = lobby.players;
    const cookies = [player.cookie, fixtures.superadmin.cookie];
    const picture = await storedPicture();
    const { code } = await lobby.document();
    // The daily routes are only reached for a day from the first puzzle on that has its puzzle.
    vi.stubEnv("DAILY_EPOCH", "2026-01-01");
    await poolQuestion();
    await ensurePuzzle(today);
    const prompt = await Prompt.create({
      question: "Name a meme with a cat",
      answers: ["Maru", "Nyan", "Tard"].map((name) => ({
        name,
        tier: "common"
      }))
    });
    const fill = (path) =>
      path
        .replace("/api/pictures/:file", picture)
        .replace(/:code/g, code)
        .replace(/:lobbyId/g, lobby.lobbyId)
        .replace(/:username/g, player.username)
        .replace(/:type/g, "classic")
        .replace(/:date/g, today)
        .replace(/:n$/, "1")
        .replace("/api/prompts/:id", `/api/prompts/${prompt.id}`)
        .replace(/:[A-Za-z]+/g, "x");

    await lobby.start();

    for (const path of declaredGetPaths()) {
      const statuses = [];
      for (const cookie of cookies) {
        const before = await snapshot();
        const res = await request
          .get(fill(path) + (QUERY[path] ?? ""))
          .set("Cookie", cookie);
        const after = await snapshot();
        const changed = Object.keys(after).filter(
          (name) => after[name] !== before[name]
        );
        expect({ path, changed }).toEqual({ path, changed: [] });
        statuses.push(res.status);
      }
      // A 400, 403 or 404 means the request stopped before the handler (a bad query, a role the route
      // refuses, a player who is not in the lobby), so one of the two callers must get past all of
      // them for the route to count. Each daily route must answer in full to both.
      if (path.startsWith("/api/daily/"))
        expect({ path, statuses }).toEqual({ path, statuses: [200, 200] });
      const reached = statuses.some((s) => ![400, 403, 404].includes(s));
      expect({ path, statuses, reached }).toMatchObject({ reached: true });
    }
  });

  it("are caught by the comparison when one writes (positive control)", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const before = await snapshot();

    await request
      .post(`/api/lobby/leave/${lobby.lobbyId}`)
      .set("Cookie", lobby.players[1].cookie)
      .send({});

    expect(JSON.stringify(await snapshot())).not.toBe(JSON.stringify(before));
  });
});
