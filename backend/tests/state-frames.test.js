import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const submit = (lobby, player, body) =>
  request
    .post(`/api/lobby/submit/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

const connect = (lobby, player) =>
  request
    .post(`/api/lobby/connect/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send({});

const post = (path, player, body = {}) =>
  request.post(path).set("Cookie", player.cookie).send(body);

const stateFrames = () =>
  socketFake.emitted.filter((frame) => frame.event === "updateState");

// Every property name anywhere in a payload, as a client would receive it.
const keysOf = (node) =>
  node && typeof node === "object"
    ? Object.entries(node).flatMap(([key, child]) => [key, ...keysOf(child)])
    : [];
const wire = (payload) => JSON.parse(JSON.stringify(payload));
const found = (payload, names) =>
  keysOf(wire(payload)).filter((key) => names.includes(key));

// Keys a game state may not carry before the round is revealed.
const HIDDEN_KEYS = [
  "correctOption",
  "explanation",
  "selectedOption",
  "answers",
  "timeSubmitted",
  "questionIds",
  "powerups",
  "answerTimeMs",
  "near"
];
const ANSWER_KEYS = HIDDEN_KEYS.slice(0, 4);

describe("frames and responses before the round is revealed", () => {
  it("leave the answer key and every pick out of each game state", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 3 });
    const [a, b, c] = lobby.players;
    await Profile.updateOne(
      { username: c.username },
      { $set: { "powerups.addTimes": 1 } }
    );
    const connected = [];
    const others = [];

    await lobby.start();
    for (const player of lobby.players) {
      connected.push((await connect(lobby, player)).body);
    }
    others.push(
      await post(`/api/lobby/use-powerup/${lobby.lobbyId}`, c, {
        powerupName: "Add Time"
      }),
      await submit(lobby, a, { round: 1, option: 2 }),
      await post(`/api/lobby/leave/${lobby.lobbyId}`, c)
    );
    connected.push((await connect(lobby, b)).body);

    expect(stateFrames()).toHaveLength(8);
    const gameStates = [
      ...stateFrames().map((frame) => frame.payload.gameState),
      ...connected.map((body) => body.lobbyDetails.gameState)
    ];
    for (const gameState of gameStates) {
      expect(found(gameState, HIDDEN_KEYS)).toEqual([]);
    }
    for (const { body } of others) {
      expect(found(body, ANSWER_KEYS)).toEqual([]);
    }
  });

  it.each([
    ["solo-classic", ["_id", "category", "difficulty", "options", "question"]],
    ["solo-knowledge", ["_id", "difficulty", "question"]]
  ])("show a %s question as exactly %j", async (type, keys) => {
    const lobby = await createLobby({ type, members: 1 });
    await lobby.start();

    const [frame] = stateFrames();

    expect(Object.keys(wire(frame.payload).gameState.question).sort()).toEqual(
      keys
    );
  });

  it("drop a key added to the stored game state", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [a, b] = lobby.players;
    await lobby.start();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $set: {
          "gameState.leak": "x",
          "gameState.question.leak": "x",
          [`gameState.playerStates.${a.username}.leak`]: "x"
        }
      }
    );

    const bodies = [
      (await connect(lobby, a)).body,
      (await submit(lobby, a, { round: 1, option: 1 })).body,
      (await submit(lobby, b, { round: 1, option: 2 })).body
    ];

    const sent = [
      ...socketFake.emitted.map((frame) => frame.payload),
      ...bodies
    ];
    expect(sent.flatMap((payload) => found(payload, ["leak"]))).toEqual([]);
  });
});

describe("a player's own pick", () => {
  it("goes only to the player's own room, in the response too", async () => {
    const lobby = await createLobby({ type: "versus-knowledge", members: 2 });
    const [a, b] = lobby.players;
    await lobby.start();

    const res = await submit(lobby, a, { round: 1, option: "Zebra Meme" });

    const own = socketFake.emitted.filter(
      (frame) => frame.event === "ownSelection"
    );
    expect(own).toEqual([
      {
        room: `user:${a.username}`,
        event: "ownSelection",
        payload: {
          round: 1,
          option: "Zebra Meme",
          at: expect.any(Date),
          locked: false,
          seq: expect.any(Number)
        }
      }
    ]);
    expect(wire(res.body.ownSelection)).toEqual(wire(own[0].payload));
    const broadcasts = stateFrames().map((frame) => frame.payload);
    expect(JSON.stringify(broadcasts)).not.toContain("Zebra Meme");
    expect(JSON.stringify((await connect(lobby, b)).body)).not.toContain(
      "Zebra Meme"
    );
  });

  it("comes back with the caller's own state, and is empty for a player who has not answered", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [a, b] = lobby.players;
    await lobby.start();
    await submit(lobby, a, { round: 1, option: 3 });

    const own = (await connect(lobby, a)).body.lobbyDetails.gameState;
    const other = (await connect(lobby, b)).body.lobbyDetails.gameState;

    expect(own.ownSelection).toEqual({
      round: 1,
      option: 3,
      at: expect.any(String),
      locked: false,
      seq: expect.any(Number)
    });
    expect(other.ownSelection).toEqual({
      round: 1,
      option: null,
      at: null,
      locked: false,
      seq: expect.any(Number)
    });
  });

  it("counts each stored answer, so the later commit has the larger seq", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [a] = lobby.players;
    await lobby.start();

    const first = await submit(lobby, a, { round: 1, option: 1 });
    const second = await submit(lobby, a, { round: 1, option: 2 });
    const repeat = await submit(lobby, a, { round: 1, option: 2 });

    expect(second.body.ownSelection.seq).toBeGreaterThan(
      first.body.ownSelection.seq
    );
    expect(repeat.body.message).toBe("Answer already recorded.");
    expect(repeat.body.ownSelection.seq).toBe(second.body.ownSelection.seq);
  });
});

describe("frames and responses after the round is revealed", () => {
  it("carry the answer key, the explanation and each player's pick and points", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [a, b] = lobby.players;
    await lobby.start();
    const { correctOption, explanation } = (await lobby.document()).gameState
      .question;
    const wrong = correctOption === 1 ? 2 : 1;

    await submit(lobby, a, { round: 1, option: wrong });
    await submit(lobby, b, { round: 1, option: correctOption });
    await lobby.lockAll();

    const { gameState } = wire(stateFrames().at(-1).payload);
    expect(gameState.answerRevealed).toBe(true);
    expect(Object.keys(gameState.question).sort()).toEqual([
      "_id",
      "category",
      "correctOption",
      "difficulty",
      "explanation",
      "options",
      "question"
    ]);
    expect(gameState.question).toMatchObject({ correctOption, explanation });
    const [pickA, pickB] = [a, b].map(
      (p) => gameState.playerStates[p.username]
    );
    expect(pickA).toMatchObject({
      selectedOption: wrong,
      correctScore: 0,
      score: 0,
      answerHistory: { 1: "wrong" }
    });
    expect(pickB).toMatchObject({
      selectedOption: correctOption,
      answerHistory: { 1: "correct" }
    });
    // A correct first-round answer scores between the 40 point floor and the 100 point ceiling.
    expect(pickB.correctScore).toBeGreaterThanOrEqual(40);
    expect(pickB.correctScore).toBeLessThanOrEqual(100);
    expect(pickB.score).toBe(pickB.correctScore);
  });

  it("show a reloading player the revealed question and everyone's pick", async () => {
    const lobby = await createLobby({ type: "versus-knowledge", members: 2 });
    const [a, b] = lobby.players;
    await lobby.start();
    await submit(lobby, a, { round: 1, option: "Zebra Meme" });
    await submit(lobby, b, { round: 1, option: "Meme 1" });
    await lobby.lockAll();

    const { gameState } = (await connect(lobby, a)).body.lobbyDetails;

    expect(gameState.answerRevealed).toBe(true);
    expect(gameState.question.correctOption).toMatch(/^Meme \d$/);
    expect(gameState.playerStates[a.username].selectedOption).toBe(
      "Zebra Meme"
    );
    expect(gameState.playerStates[b.username].selectedOption).toBe("Meme 1");
  });

  it("hide the next question's key again once the lobby advances", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;
    await lobby.start();
    await submit(lobby, player, { round: 1, option: 1 });
    await lobby.lockAll();
    socketFake.reset();

    await lobby.advance(player);

    const { gameState } = wire(stateFrames().at(-1).payload);
    expect(gameState).toMatchObject({
      currentQuestion: 2,
      answerRevealed: false
    });
    expect(found(gameState, HIDDEN_KEYS)).toEqual([]);
  });
});
