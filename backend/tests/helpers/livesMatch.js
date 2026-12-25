// A Last Meme Standing match played through the real routes, with the clock moved by hand.
import ClassicQuestion from "../../models/ClassicQuestion.js";
import Lobby from "../../models/Lobby.js";
import { createLobby } from "./lobbyBuilder.js";

export const createLives = (settings = {}, members = 3) =>
  createLobby({
    members,
    settings: { ruleset: "lives", numQuestions: 10, ...settings }
  });

/** The stored state of each player, in the order of `lobby.players`. */
export async function statesOf(lobby) {
  const { gameState } = await lobby.document();
  return lobby.players.map(
    ({ username }) => gameState.playerStates[username] ?? {}
  );
}

// Moves a deadline of the running round into the past and lets the clock act on it.
async function expire(lobby, field) {
  await Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    { $set: { [`gameState.${field}`]: new Date(Date.now() - 1000) } }
  );
  await lobby.closeDue();
}

/**
 * Plays the open round and closes it: each player answers right (true), wrong (false) or not at all
 * (null), in the order of `lobby.players`.
 */
export async function playRound(lobby, rights) {
  const correct = await lobby.correctOption();
  for (const [i, right] of rights.entries()) {
    if (right === null) continue;
    const option = right ? correct : (correct % 4) + 1;
    const res = await lobby.submit(lobby.players[i], option);
    if (res.status !== 200)
      throw new Error(`submit failed: ${res.status} ${res.body.message}`);
  }
  await expire(lobby, "closeAt");
}

/** Ends the intermission: the next round opens, or the match ends. */
export const next = (lobby) => expire(lobby, "intermissionEnd");

/** Plays the rounds one after another, ending each intermission. */
export async function playRounds(lobby, rounds) {
  for (const rights of rounds) {
    await playRound(lobby, rights);
    await next(lobby);
  }
}

/** Adds questions the match did not draw at its start, for sudden death to take. */
export const addQuestions = (count) =>
  ClassicQuestion.insertMany(
    Array.from({ length: count }, (_, i) => ({
      question: `Extra question ${i + 1}?`,
      options: ["A", "B", "C", "D"],
      correctOption: 1 + (i % 4),
      explanation: `Extra ${i + 1}`,
      category: "General",
      difficulty: 1,
      approved: true
    }))
  );
