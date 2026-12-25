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
      },
      lockedCount: 0
    });
  });

  it("counts the players who have locked in, without showing who", () => {
    const lobby = storedLobby();
    lobby.gameState.locked = { ann: true, bob: true, cy: false };
    lobby.gameState.playerStates.bob = { score: 0, absent: true };
    lobby.gameState.playerStates.cy = { score: 0 };

    const shown = publicGameState(lobby);

    // bob left: his lock no longer counts.
    expect(shown.lockedCount).toBe(1);
    expect(shown.playerStates.ann).not.toHaveProperty("locked");
    expect(shown).not.toHaveProperty("locked");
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
      answerTimeMs: 1,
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
          approved: true,
          aliases: ["doje"],
          stats: { answered: 40, correct: 10 }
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

  it("passes on the team state, and keeps the roster private", () => {
    const state = publicGameState(
      storedLobby({
        team: { teamScore: 40 },
        roster: ["ann"]
      })
    );

    expect(state).toMatchObject({ team: { teamScore: 40 } });
    expect(state).not.toHaveProperty("roster");
  });

  it("has no question or players to show for a lobby that has not started", () => {
    const waiting = publicGameState({
      gameType: "solo-classic",
      gameState: { currentQuestion: 0, question: null, playerStates: {} }
    });

    expect(waiting).toEqual({
      currentQuestion: 0,
      lockedCount: 0,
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
    expect(playerStates.constructor).toEqual({ score: 2, submitted: false });

    lobby.gameState.answerRevealed = true;

    expect(publicGameState(lobby).playerStates.constructor).toEqual({
      score: 2,
      submitted: false,
      selectedOption: 0
    });
  });
});

describe("publicGameState of stored player data", () => {
  it("carries each listed key of the last match result and nothing else", () => {
    const row = {
      score: 200,
      accuracy: { correct: 2, played: 3 },
      bestStreak: 1,
      coins: 2,
      rounds: ["right", "wrong", "right"]
    };

    const shown = publicGameState(
      storedLobby({ lastMatch: { ann: { ...row, internalNote: "x" } } })
    );

    expect(shown.lastMatch).toEqual({ ann: row });
  });

  it("derives submitted and the revealed pick from the answers, not from stored player fields", () => {
    const stale = (gameType, answerRevealed) => {
      const lobby = storedLobby({ answers: {}, answerRevealed });
      lobby.gameType = gameType;
      Object.assign(lobby.gameState.playerStates.ann, {
        submitted: true,
        selectedOption: 3
      });
      return publicGameState(lobby).playerStates.ann;
    };

    expect(stale("versus-classic", false)).toMatchObject({ submitted: false });
    expect(stale("versus-classic", false)).not.toHaveProperty("selectedOption");
    expect(stale("versus-classic", true)).toMatchObject({
      submitted: false,
      selectedOption: 0
    });
    expect(stale("versus-classic", true)).not.toHaveProperty("answerTimeMs");
    expect(stale("versus-knowledge", true)).toMatchObject({
      submitted: false,
      selectedOption: ""
    });
  });

  it("publishes whether a player has left the match", () => {
    const lobby = storedLobby();
    lobby.gameState.playerStates.ann.absent = true;

    expect(publicGameState(lobby).playerStates.ann.absent).toBe(true);
  });
});

describe("ownSelection", () => {
  it("returns the player's option and its server time for the open round", () => {
    expect(ownSelection(storedLobby({ v: 4 }), "ann")).toEqual({
      round: 2,
      option: 3,
      at: new Date(1),
      seq: 4,
      locked: false
    });
  });

  it("carries the lobby's write counter, so a client can order its own confirmations", () => {
    expect(ownSelection(storedLobby({ v: 7 }), "ann")).toMatchObject({
      option: 3,
      seq: 7
    });
  });

  it.each(["bob", "constructor", "__proto__"])(
    "returns no option for %s, who has not answered",
    (user) => {
      expect(ownSelection(storedLobby({ v: 4 }), user)).toEqual({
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
