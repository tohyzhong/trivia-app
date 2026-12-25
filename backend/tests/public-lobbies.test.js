import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const listed = () =>
  request.get("/api/lobby/public").set("Cookie", fixtures.basic.cookie);

const insertLobby = (lobbyId, overrides = {}) =>
  Lobby.create({
    lobbyId,
    host: `host-${lobbyId}`,
    gameType: "versus-classic",
    status: "waiting",
    players: { [`host-${lobbyId}`]: { profilePicture: "p.png" } },
    gameSettings: { name: lobbyId, publicVisible: true },
    createdAt: new Date(2026, 0, 1),
    ...overrides
  });

describe("the public lobby list", () => {
  it("shows of a player the picture only, though the lobby keeps a badge", async () => {
    await insertLobby("badged", {
      players: {
        veteran: {
          profilePicture: "v.png",
          level: 12,
          prestige: 3,
          equipped: { title: "level-10" }
        }
      }
    });

    const [lobby] = (await listed()).body.lobbies;

    expect(lobby.players).toEqual({ veteran: { profilePicture: "v.png" } });
  });

  it("lists only waiting, publicly visible lobbies that are not solo", async () => {
    await insertLobby("open");
    await insertLobby("private", {
      gameSettings: { name: "private", publicVisible: false }
    });
    await insertLobby("started", { status: "in-progress" });
    await insertLobby("alone", { gameType: "solo-classic" });

    const res = await listed();

    expect(res.body.lobbies.map((l) => l.lobbyId)).toEqual(["open"]);
  });

  it("shows a lobby's id, host, type, settings and players, and nothing else", async () => {
    await insertLobby("open");

    const [lobby] = (await listed()).body.lobbies;

    expect(Object.keys(lobby).sort()).toEqual([
      "gameSettings",
      "gameType",
      "host",
      "lobbyId",
      "players"
    ]);
  });

  it("lists lobbies created at the same moment with the later stored one first", async () => {
    await insertLobby("first");
    await insertLobby("second");

    const res = await listed();

    expect(res.body.lobbies.map((l) => l.lobbyId)).toEqual(["second", "first"]);
  });
});
