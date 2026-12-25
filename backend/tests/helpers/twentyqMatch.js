// A Meme 20 Questions match for tests: the memes, the fake judge and the two player routes.
import { normalizeAnswer } from "../../game/rules.js";
import Lobby from "../../models/Lobby.js";
import TwentyQMeme from "../../models/TwentyQMeme.js";
import { fakeClient } from "./jevFake.js";
import { createLobby } from "./lobbyBuilder.js";
import { request } from "./testApp.js";

export const MEMES = [
  {
    name: "Grumpy Cat",
    aliases: ["Tardar Sauce"],
    description:
      "A real cat whose permanent frown made her famous after a 2012 post."
  },
  {
    name: "Keyboard Cat",
    aliases: ["Fatso"],
    description:
      "A home video of an orange cat in a blue shirt playing an electric piano."
  },
  {
    name: "Distracted Boyfriend",
    aliases: ["Man Looking Back"],
    description:
      "A stock photo of a man turning to look at a passing woman beside his partner."
  }
];

const keyOf = (text) => normalizeAnswer(text).replaceAll(" ", "");

export const seedMemes = (memes = MEMES) =>
  TwentyQMeme.insertMany(
    memes.map((meme) => ({
      ...meme,
      keys: [meme.name, ...meme.aliases].map(keyOf)
    }))
  );

/** The judge answering every question with the probability `p` that the statement is true. */
export const judgeSays = (p) =>
  fakeClient(async () => ({ answers: { holds: { type: "noul", noul: p } } }));

export const memeLobby = ({ settings, ...options } = {}) =>
  createLobby({
    type: "versus-knowledge",
    ...options,
    settings: { ruleset: "twentyq", ...settings }
  });

/** A started match over the seeded memes, one round per meme. */
export async function startedMatch({ memes = MEMES, ...options } = {}) {
  await seedMemes(memes);
  const lobby = await memeLobby({
    ...options,
    settings: { numQuestions: memes.length, ...options.settings }
  });
  await lobby.start();
  return lobby;
}

export const gameState = async (lobby) => (await lobby.document()).gameState;

/** The meme of the open round, as the server keeps it. */
export const hidden = async (lobby) => {
  const { promptDocs, round } = await gameState(lobby);
  return promptDocs[round - 1];
};

const send = async (path, lobby, player, text, round) =>
  request
    .post(`/api/knowledgelobby/${path}/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send({ round: round ?? (await gameState(lobby)).round, text });

export const ask = (lobby, player, text, round) =>
  send("ask", lobby, player, text, round);
export const guess = (lobby, player, text, round) =>
  send("guess", lobby, player, text, round);

/** Puts `count` answered questions of `by` in the open round's log. */
export const fillLog = (lobby, count, by = "someone") =>
  Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    {
      $set: {
        "gameState.twentyq.asked": Array.from({ length: count }, (_, i) => ({
          by,
          text: `filler ${i}`,
          norm: `filler ${i}`,
          answer: "no"
        }))
      }
    }
  );

/** Closes the open round as the clock does once its time is up. */
export async function timeOut(lobby) {
  await lobby.openedSecondsAgo(600);
  await lobby.closeDue();
  return gameState(lobby);
}

export async function nextRound(lobby) {
  for (const player of lobby.players) await lobby.advance(player);
  return gameState(lobby);
}
