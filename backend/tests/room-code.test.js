import { afterEach, describe, expect, it, vi } from "vitest";
import { newRoomCode } from "../game/roomCode.js";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

// The real generator, which a test can override to force a collision.
vi.mock("../game/roomCode.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, newRoomCode: vi.fn(actual.newRoomCode) };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(newRoomCode).mockReset();
});

// Upper-case letters and digits without 0, O, 1, I and L.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE = /^[A-HJKMNP-Z2-9]{6}$/;

const create = (user = fixtures.basic) =>
  request
    .post("/api/knowledgelobby/create")
    .set("Cookie", user.cookie)
    .send({ gameType: "coop-knowledge" });

const lookup = (code, user = fixtures.superadmin) =>
  request.get(`/api/lobby/code/${code}`).set("Cookie", user.cookie);

const stored = (lobbyId) => Lobby.collection.findOne({ lobbyId });

// A lobby whose code the test chooses, made through the real create route.
async function lobbyWithCode(code, gameType = "coop-knowledge") {
  vi.mocked(newRoomCode).mockReturnValueOnce(code);
  const res = await request
    .post("/api/knowledgelobby/create")
    .set("Cookie", fixtures.basic.cookie)
    .send({ gameType });
  return res.body.lobbyId;
}

describe("a room code", () => {
  it("is six characters drawn from the whole unambiguous alphabet", () => {
    const codes = Array.from({ length: 2000 }, () => newRoomCode());

    expect(codes.filter((code) => !CODE.test(code))).toEqual([]);
    expect([...new Set(codes.join(""))].sort().join("")).toBe(ALPHABET);
  });

  it("is stored on every new lobby", async () => {
    const res = await create();

    expect(res.status).toBe(201);
    expect((await stored(res.body.lobbyId)).code).toMatch(CODE);
  });

  it("belongs to one lobby only", async () => {
    await Lobby.collection.insertOne({
      lobbyId: "a",
      host: "a",
      code: "ABC234"
    });

    await expect(
      Lobby.collection.insertOne({ lobbyId: "b", host: "b", code: "ABC234" })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it("is drawn again when another lobby holds it", async () => {
    await lobbyWithCode("ABC234");
    vi.mocked(newRoomCode)
      .mockReturnValueOnce("ABC234")
      .mockReturnValueOnce("XYZ789");

    const res = await create(fixtures.superadmin);

    expect(res.status).toBe(201);
    expect((await stored(res.body.lobbyId)).code).toBe("XYZ789");
  });

  it("answers 503 and creates nothing after five taken codes", async () => {
    await lobbyWithCode("ABC234");
    vi.mocked(newRoomCode).mockClear().mockReturnValue("ABC234");

    const res = await create(fixtures.superadmin);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      message: expect.stringMatching(/room code/i)
    });
    expect(newRoomCode).toHaveBeenCalledTimes(5);
    expect(await Lobby.countDocuments()).toBe(1);
  });

  it("rides in the lobby state a member receives", async () => {
    const lobbyId = await lobbyWithCode("ABC234");

    const res = await request
      .post(`/api/lobby/connect/${lobbyId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({});

    expect(res.body.lobbyDetails.code).toBe("ABC234");
  });

  it("may be missing from a stored lobby, which still loads and saves", async () => {
    await Lobby.collection.insertMany(
      ["a", "b"].map((id) => ({
        lobbyId: id,
        host: id,
        gameType: "coop-classic",
        status: "waiting"
      }))
    );

    for (const lobby of await Lobby.find()) {
      lobby.lastActivity = new Date();
      await lobby.save();
      expect(lobby.code).toBeUndefined();
    }
    expect(await Lobby.countDocuments()).toBe(2);
  });
});

describe("GET /api/lobby/code/:code", () => {
  it.each(["ABC234", "abc234"])(
    "answers %s with the lobby id and nothing else",
    async (typed) => {
      const lobbyId = await lobbyWithCode("ABC234");

      const res = await lookup(typed);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ lobbyId });
    }
  );

  it.each([
    "ABC23",
    "ABC2345",
    "ABC230",
    "ABC23O",
    "ABC231",
    "ABC23I",
    "ABC23l",
    "ABC-23",
    "ABC23%C5%BF"
  ])("answers 400 to %s", async (code) => {
    expect((await lookup(code)).status).toBe(400);
  });

  it("answers 404 to a code no lobby holds", async () => {
    await lobbyWithCode("ABC234");

    const res = await lookup("XYZ789");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: expect.stringMatching(/lobby/i) });
  });

  it("answers 500 when the lookup fails, and logs the cause without sending it", async () => {
    const failure = new Error("database down");
    vi.spyOn(Lobby.collection, "findOne").mockRejectedValueOnce(failure);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await lookup("ABC234");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: expect.stringMatching(/lobby/i) });
    expect(res.text).not.toContain(failure.message);
    expect(logged).toHaveBeenCalledWith(failure);
  });

  it("answers 404 to a solo lobby, which takes no join request", async () => {
    await lobbyWithCode("ABC234", "solo-knowledge");

    expect((await lookup("ABC234")).status).toBe(404);
  });

  it("answers 404 once the lobby has ended", async () => {
    const lobbyId = await lobbyWithCode("ABC234");
    await request
      .post(`/api/lobby/leave/${lobbyId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({});

    expect((await lookup("ABC234")).status).toBe(404);
  });

  it("finds a running match, whose join request says it has started", async () => {
    const lobby = await createLobby();
    await lobby.start();
    const { code, lobbyId } = await lobby.document();

    const found = await lookup(code);
    const join = await request
      .post(`/api/lobby/requestjoin/${found.body.lobbyId}`)
      .set("Cookie", fixtures.superadmin.cookie)
      .send({});

    expect(found.body).toEqual({ lobbyId });
    expect(join.status).toBe(409);
  });

  it("answers 401 without a session", async () => {
    expect((await request.get("/api/lobby/code/ABC234")).status).toBe(401);
  });

  it("answers 429 to an account after twenty tries, and only to it", async () => {
    for (let i = 0; i < 20; i++) await lookup("XYZ789");

    const limited = await lookup("XYZ789");
    const other = await lookup("XYZ789", fixtures.basic);

    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBeDefined();
    expect(other.status).toBe(404);
  });
});
