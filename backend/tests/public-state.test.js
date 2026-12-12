import { afterEach, describe, expect, it, vi } from "vitest";
import { ownSelection, publicGameState } from "../game/publicState.js";
import {
  connectClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { fixtures } from "./helpers/users.js";

// A stored game state with a field for every kind of data the lobby document can hold.
const storedLobby = (overrides = {}) => ({
  gameType: "versus-classic",
  gameState: {
    currentQuestion: 2,
    answerRevealed: false,
    lastUpdate: new Date(0),
    questionIds: ["q1", "q2"],
    internalNote: "x",
    question: {
      _id: "q2",
      question: "Q?",
      options: ["A", "B"],
      category: "General",
      difficulty: 2,
      correctOption: 2,
      explanation: "Because.",
      approved: true
    },
    playerStates: {
      ann: {
        score: 120,
        correctScore: 0,
        streakBonus: 0,
        answerHistory: { 1: "correct" },
        submitted: true,
        ready: false,
        selectedOption: 3,
        timeSubmitted: new Date(1),
        powerups: { "Add Time": true }
      }
    },
    answers: { ann: { option: 3, at: new Date(1) } },
    answerSeq: 4,
    ...overrides
  }
});

describe("publicGameState of a classic lobby", () => {
  it("keeps the question text, options, category and difficulty before the reveal", () => {
    expect(publicGameState(storedLobby())).toEqual({
      currentQuestion: 2,
      answerRevealed: false,
      lastUpdate: new Date(0),
      question: {
        _id: "q2",
        question: "Q?",
        options: ["A", "B"],
        category: "General",
        difficulty: 2
      },
      playerStates: {
        ann: {
          score: 120,
          correctScore: 0,
          streakBonus: 0,
          answerHistory: { 1: "correct" },
          submitted: true,
          ready: false
        }
      }
    });
  });

  it("adds the answer key, the explanation and each pick once the round is revealed", () => {
    const revealed = publicGameState(storedLobby({ answerRevealed: true }));

    expect(revealed.question).toEqual({
      _id: "q2",
      question: "Q?",
      options: ["A", "B"],
      category: "General",
      difficulty: 2,
      correctOption: 2,
      explanation: "Because."
    });
    expect(revealed.playerStates.ann).toMatchObject({
      selectedOption: 3,
      score: 120
    });
    expect(revealed.playerStates.ann).not.toHaveProperty("timeSubmitted");
    expect(revealed.playerStates.ann).not.toHaveProperty("powerups");
  });
});

describe("publicGameState of other lobbies", () => {
  it("shows a knowledge question as image and difficulty, then adds the answer and its contributor", () => {
    const knowledge = {
      gameType: "solo-knowledge",
      gameState: {
        ...storedLobby().gameState,
        question: {
          _id: "k1",
          question: "meme.jpg",
          difficulty: 1,
          correctOption: "Doge",
          createdBy: "ann",
          approved: true
        }
      }
    };

    expect(publicGameState(knowledge).question).toEqual({
      _id: "k1",
      question: "meme.jpg",
      difficulty: 1
    });
    expect(
      publicGameState({
        ...knowledge,
        gameState: { ...knowledge.gameState, answerRevealed: true }
      }).question
    ).toEqual({
      _id: "k1",
      question: "meme.jpg",
      difficulty: 1,
      correctOption: "Doge",
      createdBy: "ann"
    });
  });

  it("passes on the countdown and the team state, and keeps the roster private", () => {
    const state = publicGameState(
      storedLobby({
        countdownStarted: true,
        countdownStartTime: new Date(5),
        team: { teamScore: 40 },
        roster: ["ann"]
      })
    );

    expect(state).toMatchObject({
      countdownStarted: true,
      countdownStartTime: new Date(5),
      team: { teamScore: 40 }
    });
    expect(state).not.toHaveProperty("roster");
  });

  it("has no question or players to show for a lobby that has not started", () => {
    const waiting = publicGameState({
      gameType: "solo-classic",
      gameState: { currentQuestion: 0, question: null, playerStates: {} }
    });

    expect(waiting).toEqual({
      currentQuestion: 0,
      question: null,
      playerStates: {}
    });
  });

  it("keeps a player named like a prototype key as an own entry", () => {
    const lobby = storedLobby();
    lobby.gameState.playerStates = {
      ["__proto__"]: { score: 1 },
      constructor: { score: 2 }
    };

    const { playerStates } = publicGameState(lobby);

    expect(Object.getPrototypeOf(playerStates)).toBe(Object.prototype);
    expect(Object.keys(playerStates).sort()).toEqual([
      "__proto__",
      "constructor"
    ]);
    expect(playerStates.constructor).toEqual({ score: 2 });
  });
});

describe("ownSelection", () => {
  it("returns the player's option and its server time for the open round", () => {
    expect(ownSelection(storedLobby(), "ann")).toEqual({
      round: 2,
      option: 3,
      at: new Date(1),
      seq: 4,
      locked: false
    });
  });

  it.each(["bob", "constructor", "__proto__"])(
    "returns no option for %s, who has not answered",
    (user) => {
      expect(ownSelection(storedLobby(), user)).toEqual({
        round: 2,
        option: null,
        at: null,
        seq: 4,
        locked: false
      });
    }
  );

  it("returns no option when the lobby has no answers yet", () => {
    const lobby = storedLobby();
    delete lobby.gameState.answers;

    expect(ownSelection(lobby, "ann").option).toBeNull();
  });
});

describe("the socket room of a user", () => {
  let server;
  const clients = [];

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
  });

  it("delivers an event sent to user:<username> to that user's sockets only", async () => {
    server = await startSocketServer();
    const basic = await connectClient(server.url, fixtures.basic.cookie);
    const admin = await connectClient(server.url, fixtures.admin.cookie);
    clients.push(basic, admin);
    const basicGets = waitFor(basic, "ownSelection");
    const adminGets = waitFor(admin, "ownSelection");

    const { getSocketIO } = await vi.importActual("../socket.js");
    getSocketIO()
      .to(`user:${fixtures.basic.username}`)
      .emit("ownSelection", { round: 1 });
    getSocketIO()
      .to(`user:${fixtures.admin.username}`)
      .emit("ownSelection", { round: 2 });

    expect(await basicGets).toEqual({ round: 1 });
    expect(await adminGets).toEqual({ round: 2 });
  });
});

describe("rooms a client may ask to join", () => {
  const LOBBY_ID = "123e4567-e89b-42d3-a456-426614174000";
  let server;
  const clients = [];

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
  });

  // Two real clients, `rival` listening for what is sent to `owner`'s room and then to its own.
  async function twoPlayers() {
    server = await startSocketServer();
    const owner = await connectClient(server.url, fixtures.basic.cookie);
    const rival = await connectClient(server.url, fixtures.admin.cookie);
    clients.push(owner, rival);
    const { getSocketIO } = await vi.importActual("../socket.js");
    const received = [];
    rival.on("ownSelection", (payload) => received.push(payload));
    // A join that is accepted shows the server handled every earlier event of this client.
    const settle = async () => {
      const joined = waitFor(rival, "lobbyJoined");
      rival.emit("joinLobby", LOBBY_ID);
      await joined;
    };
    const sendToOwnerThenRival = async () => {
      const marker = waitFor(rival, "ownSelection");
      getSocketIO()
        .to(`user:${fixtures.basic.username}`)
        .emit("ownSelection", { for: "owner" });
      getSocketIO()
        .to(`user:${fixtures.admin.username}`)
        .emit("ownSelection", { for: "rival" });
      await marker;
      return received;
    };
    return { rival, settle, sendToOwnerThenRival };
  }

  it.each([
    ["a user room", `user:${fixtures.basic.username}`],
    ["a list of rooms", [`user:${fixtures.basic.username}`]],
    ["a number", 7],
    ["an object", { room: `user:${fixtures.basic.username}` }]
  ])("does not put the client in %s", async (_label, room) => {
    const { rival, settle, sendToOwnerThenRival } = await twoPlayers();

    rival.emit("joinLobby", room);
    await settle();

    expect(await sendToOwnerThenRival()).toEqual([{ for: "rival" }]);
  });

  it("keeps a client in its own user room when it asks to leave it", async () => {
    const { rival, settle, sendToOwnerThenRival } = await twoPlayers();

    rival.emit("leaveLobby", `user:${fixtures.admin.username}`);
    await settle();

    expect(await sendToOwnerThenRival()).toEqual([{ for: "rival" }]);
  });

  it("still lets a client join a lobby by its id", async () => {
    const { settle } = await twoPlayers();

    await expect(settle()).resolves.toBeUndefined();
  });
});
