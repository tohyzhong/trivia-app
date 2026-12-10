import { afterEach, describe, expect, it, vi } from "vitest";
import { reportedChat } from "../game/membership.js";
import Lobby from "../models/Lobby.js";

afterEach(() => vi.restoreAllMocks());

const lobbyWith = (lobbyId, members, line) =>
  Lobby.create({
    lobbyId,
    host: members[0],
    gameType: "versus-classic",
    players: Object.fromEntries(members.map((name) => [name, { ready: true }])),
    chatMessages: [{ sender: "reported", message: line }]
  });

describe("the chat lines read for a report", () => {
  it("come from the named lobby only", async () => {
    await lobbyWith("elsewhere", ["someone"], "said elsewhere");
    await lobbyWith("reported-in", ["reporter", "reported"], "said here");

    const lines = await reportedChat("reported", "reported-in", "reporter");

    expect(lines.map(({ message }) => message)).toEqual(["said here"]);
  });

  it("are none when the lobby is deleted right after the membership check", async () => {
    await lobbyWith("closing", ["reporter", "reported"], "said here");
    vi.spyOn(Lobby, "findOne").mockResolvedValueOnce(null);

    const lines = await reportedChat("reported", "closing", "reporter");

    expect(lines).toBeNull();
  });
});
