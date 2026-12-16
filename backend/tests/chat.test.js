import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const send = (lobby, message) =>
  request
    .post(`/api/lobby/chat/${lobby.lobbyId}`)
    .set("Cookie", lobby.players[0].cookie)
    .send({ message });

const chatEmits = () =>
  socketFake.emitted.filter((entry) => entry.event === "updateChat");

const stored = async (lobby) =>
  (await Lobby.collection.findOne({ lobbyId: lobby.lobbyId })).chatMessages;

describe("chat message validation", () => {
  it.each([
    ["an object", { a: 1 }],
    ["an array", ["hi"]],
    ["a number", 5],
    ["blank text", "   "],
    ["text over 300 characters", "x".repeat(301)]
  ])("rejects %s with 400 and neither stores nor emits it", async (_, bad) => {
    const lobby = await createLobby({ members: 2 });
    const before = (await stored(lobby)).length;
    socketFake.emitted.length = 0;

    const res = await send(lobby, bad);

    expect(res.status).toBe(400);
    expect(await stored(lobby)).toHaveLength(before);
    expect(chatEmits()).toHaveLength(0);
  });

  it("stores the trimmed text of a message of exactly 300 characters", async () => {
    const lobby = await createLobby({ members: 2 });
    const text = "y".repeat(300);

    expect((await send(lobby, `  ${text} `)).status).toBe(200);

    expect((await stored(lobby)).at(-1).message).toBe(text);
  });
});

describe("chat history bound", () => {
  it("keeps the newest 100 messages, so the 101st evicts the 1st", async () => {
    const lobby = await createLobby({ members: 2 });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { chatMessages: [] } }
    );

    for (let n = 1; n <= 101; n++) await send(lobby, `m${n}`);

    const messages = (await stored(lobby)).map((entry) => entry.message);
    expect(messages).toHaveLength(100);
    expect(messages[0]).toBe("m2");
    expect(messages.at(-1)).toBe("m101");
  });
});

describe("chat broadcast", () => {
  it("emits only the new message to the lobby room", async () => {
    const lobby = await createLobby({ members: 2 });
    socketFake.emitted.length = 0;

    await send(lobby, "hello");

    const [emit, ...rest] = chatEmits();
    expect(rest).toHaveLength(0);
    expect(emit.room).toBe(lobby.lobbyId);
    expect(emit.payload).toEqual({
      chatMessage: {
        sender: lobby.players[0].username,
        message: "hello",
        timestamp: expect.any(Date)
      }
    });
  });

  it("does not refresh lastActivity", async () => {
    const lobby = await createLobby({ members: 2 });
    const idleSince = new Date(Date.now() - 60 * 60 * 1000);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { lastActivity: idleSince } }
    );

    await send(lobby, "hello");

    const after = await Lobby.collection.findOne({ lobbyId: lobby.lobbyId });
    expect(after.lastActivity).toEqual(idleSince);
  });
});

describe("chat history bound for system lines", () => {
  const post = (lobby, action, player = lobby.players[0]) =>
    request
      .post(`/api/lobby/${action}/${lobby.lobbyId}`)
      .set("Cookie", player.cookie)
      .send({});

  it("keeps the newest 100 when a player connects to a full chat", async () => {
    const lobby = await createLobby({ members: 2 });
    const filler = Array.from({ length: 100 }, (_, n) => ({
      sender: "x",
      message: `f${n}`,
      timestamp: new Date()
    }));
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { chatMessages: filler } }
    );

    expect((await post(lobby, "connect")).status).toBe(200);

    const messages = await stored(lobby);
    expect(messages).toHaveLength(100);
    expect(messages.at(-1).message).toBe(
      `${lobby.players[0].username} has connected.`
    );
  });

  it("keeps the newest 100 when a player leaves a full chat", async () => {
    const lobby = await createLobby({ members: 3 });
    const filler = Array.from({ length: 100 }, (_, n) => ({
      sender: "x",
      message: `f${n}`,
      timestamp: new Date()
    }));
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { chatMessages: filler } }
    );
    const leaver = lobby.players[2];

    expect((await post(lobby, "leave", leaver)).status).toBe(200);

    const messages = await stored(lobby);
    expect(messages).toHaveLength(100);
    expect(messages.at(-1).message).toBe(`${leaver.username} has left.`);
  });
});

describe("status codes", () => {
  it("answers 409 when the host starts a lobby that already started", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await request
      .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Lobby has already started.");
  });
});

describe("knowledge lobby creation", () => {
  it("does not copy the chat ban onto the host's player entry", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });

    const { players } = await lobby.document();

    expect(Object.keys(players[lobby.host.username])).not.toContain("chatBan");
  });
});
