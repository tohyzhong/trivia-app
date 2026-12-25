import { beforeEach, describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import {
  BASE_CURRENCY,
  givePlayersCurrency,
  playToTheLastAdvance,
  profileOf
} from "./helpers/finishedMatch.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const POWERUPS = { hintBoosts: 2, addTimes: 1, doublePoints: 3 };
// A match the host finished before this one.
const EARLIER_ENTRY = { type: "solo-classic", state: "solo", color: "solo" };
// The versus counters both players bring into the match.
const EARLIER_COUNTERS = {
  correct: 5,
  total: 10,
  score: 1000,
  wonMatches: 2,
  totalMatches: 4
};
const HOST_ANSWERS = { 1: "correct", 2: "correct", 3: "correct" };
const GUEST_ANSWERS = { 1: "wrong", 2: "correct", 3: "wrong" };

// A versus match waiting for its final advance.
async function finalAdvance() {
  const lobby = await createLobby({ type: "versus-classic", members: 2 });
  const [host, guest] = lobby.players;
  await givePlayersCurrency(lobby);
  await Profile.collection.updateMany(
    { username: { $in: [host.username, guest.username] } },
    {
      $set: {
        powerups: POWERUPS,
        profilePicture: "avatar.jpg",
        "leaderboardStats.classic.versus.overall": EARLIER_COUNTERS
      }
    }
  );
  await Profile.collection.updateOne(
    { username: host.username },
    { $set: { matchHistory: [EARLIER_ENTRY] } }
  );
  await playToTheLastAdvance(lobby, lobby.players, {
    [host.username]: 314,
    [guest.username]: 100
  });
  // Stored like the scores: a second category, and a guest who got only round 2 right.
  await Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    {
      $set: {
        "gameState.questionCategories": ["General", "Slang", "Slang"],
        [`gameState.playerStates.${guest.username}.answerHistory`]:
          GUEST_ANSWERS
      }
    }
  );
  return { lobby, host, guest };
}

describe("an intermission request without a session", () => {
  it("is refused with 401", async () => {
    const res = await request.post("/api/lobby/intermission-ready/any-lobby");

    expect(res.status).toBe(401);
  });
});

describe("the final advance of a versus match", () => {
  let lobby;
  let host;
  let guest;

  beforeEach(async () => {
    ({ lobby, host, guest } = await finalAdvance());
  });

  const finish = async () => {
    await lobby.advance(host);
    return lobby.advance(guest);
  };

  const matchEntry = (own) => ({
    type: "versus-classic",
    totalPlayed: 3,
    date: expect.any(Date),
    difficulty: 5,
    playerScoreSummary: {
      [host.username]: { correct: 3, score: 314 },
      [guest.username]: { correct: 1, score: 100 }
    },
    teamScore: 0,
    teamAnswerHistory: {},
    ...own
  });

  it("returns the lobby to waiting", async () => {
    const res = await finish();

    expect(res.status).toBe(200);
    expect(await lobby.document()).toMatchObject({
      status: "waiting",
      gameState: { phase: "LOBBY" }
    });
  });

  it("pays a coin for each hundred points and leaves the power-ups", async () => {
    await finish();

    const winner = await profileOf(host);
    const loser = await profileOf(guest);
    expect(winner.coins).toEqual({ earned: 3, bought: BASE_CURRENCY });
    expect(loser.coins).toEqual({ earned: 1, bought: BASE_CURRENCY });
    expect(winner.powerups).toEqual(POWERUPS);
    expect(loser.powerups).toEqual(POWERUPS);
  });

  it("adds the win to the winner's leaderboard counters", async () => {
    await finish();

    const categories = {
      General: { correct: 1, total: 1 },
      Slang: { correct: 2, total: 2 }
    };
    const { classic } = (await profileOf(host)).leaderboardStats;
    expect(classic.versus).toEqual({
      overall: {
        correct: 8,
        total: 13,
        score: 1314,
        wonMatches: 3,
        totalMatches: 5
      },
      ...categories
    });
    expect(classic.overall).toEqual({
      overall: {
        correct: 3,
        total: 3,
        score: 314,
        wonMatches: 1,
        totalMatches: 1
      },
      ...categories
    });
  });

  it("counts the loser's answers and match, and no win", async () => {
    await finish();

    const categories = {
      General: { correct: 0, total: 1 },
      Slang: { correct: 1, total: 2 }
    };
    const { classic } = (await profileOf(guest)).leaderboardStats;
    expect(classic.versus).toEqual({
      overall: {
        correct: 6,
        total: 13,
        score: 1100,
        wonMatches: 2,
        totalMatches: 5
      },
      ...categories
    });
    expect(classic.overall).toEqual({
      overall: {
        correct: 1,
        total: 3,
        score: 100,
        wonMatches: 0,
        totalMatches: 1
      },
      ...categories
    });
  });

  it("appends a won first place to the winner's history", async () => {
    await finish();

    expect((await profileOf(host)).matchHistory).toEqual([
      EARLIER_ENTRY,
      matchEntry({
        state: "1st",
        color: "win",
        correctNumber: 3,
        answerHistory: HOST_ANSWERS,
        categoryStats: {
          General: { correct: 1, total: 1 },
          Slang: { correct: 2, total: 2 }
        }
      })
    ]);
  });

  it("records the loser's match as a lost second place", async () => {
    await finish();

    expect((await profileOf(guest)).matchHistory).toEqual([
      matchEntry({
        state: "2nd",
        color: "lose",
        correctNumber: 1,
        answerHistory: GUEST_ANSWERS,
        categoryStats: {
          General: { correct: 0, total: 1 },
          Slang: { correct: 1, total: 2 }
        }
      })
    ]);
  });

  it("leaves each profile picture", async () => {
    await finish();

    expect((await profileOf(host)).profilePicture).toBe("avatar.jpg");
    expect((await profileOf(guest)).profilePicture).toBe("avatar.jpg");
  });
});
