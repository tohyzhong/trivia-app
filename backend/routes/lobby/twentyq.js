// The two calls of a Meme 20 Questions round: a question to the judge and a guess at the meme.
import Lobby from "../../models/Lobby.js";
import { getSocketIO } from "../../socket.js";
import { emitState, tryTick } from "../../game/clock.js";
import { canFinishEarly, finishEarly } from "../../game/earlyFinish.js";
import { answerCutoff } from "../../game/powerups.js";
import { ownSelection } from "../../game/publicState.js";
import { PHASE, writeLobby } from "../../game/transition.js";
import {
  MAX_GUESSES,
  MAX_QUESTIONS,
  SPENT,
  fairShare,
  isTheMeme,
  playsMemes,
  questionKey
} from "../../game/twentyq.js";
import { answerTo } from "../../game/twentyqJudge.js";
import { schemas, validate } from "../../utils/validate.js";
import { requireVerifiedPlayer } from "../authMiddleware.js";
import { knowledgeRouter } from "./router.js";

const guards = [requireVerifiedPlayer, validate({ body: schemas.twentyq })];

// Well past the judge's own deadline.
const STALE_SLOT_MS = 10_000;

// A slot whose answer was never written (the server stopped between the two writes) is given back,
// so it blocks nobody and uses up no question.
function releaseStale(lobbyId, now) {
  const stale = { answer: null, at: { $lt: new Date(now - STALE_SLOT_MS) } };
  return writeLobby(
    { lobbyId, "gameState.twentyq.asked": { $elemMatch: stale } },
    { $pull: { "gameState.twentyq.asked": stale } }
  );
}

const read = (lobbyId, username) =>
  Lobby.collection.findOne({
    lobbyId,
    [`players.${username}`]: { $exists: true }
  });

// The questions `username` has asked this round: a slot a wrong guess spent is not one. The
// reserve write counts the same thing in its own filter, so both stay one rule.
const askedBy = (asked, username) =>
  asked.filter((q) => q.by === username && q.answer !== SPENT).length;

/**
 * Why `username` cannot act on the round `round` of `lobby`, as [status, message], or null. A late
 * request is also the moment to close a round whose timer was lost.
 */
async function roundRefusal(lobby, { username, round }, now) {
  if (!lobby) return [404, "Lobby or player not found."];
  if (!playsMemes(lobby))
    return [409, "This lobby is not playing Meme 20 Questions."];
  const { phase, round: current, closeAt, twentyq } = lobby.gameState;
  if (phase !== PHASE.OPEN || current !== round)
    return [409, "That round is over."];
  if (new Date(closeAt) <= now) {
    await tryTick(lobby.lobbyId);
    return [409, "Time is up."];
  }
  return Object.hasOwn(twentyq.solved, username)
    ? [409, "You have already solved this meme."]
    : null;
}

// The write applies only to the open round the player saw, while their time runs and they have
// not solved it.
const inRound = (lobbyId, username, round, now) => ({
  lobbyId,
  "gameState.phase": PHASE.OPEN,
  "gameState.round": round,
  "gameState.twentyq": { $exists: true },
  [`players.${username}`]: { $exists: true },
  [`gameState.twentyq.solved.${username}`]: { $exists: false },
  $expr: { $gt: [answerCutoff(username), now] }
});

// Takes one of the shared slots before the judge is asked, so calls never outnumber slots: one
// unanswered question a player, one slot a question, and at most the player's share of the pool.
function reserve({ lobbyId, username, round, text, norm }, now, share) {
  const open = inRound(lobbyId, username, round, now);
  return writeLobby(
    {
      ...open,
      [`gameState.twentyq.asked.${MAX_QUESTIONS - 1}`]: { $exists: false },
      "gameState.twentyq.asked.norm": { $ne: norm },
      "gameState.twentyq.asked": {
        $not: { $elemMatch: { by: username, answer: null } }
      },
      $expr: {
        $and: [
          open.$expr,
          {
            $lt: [
              {
                $size: {
                  $filter: {
                    // A lobby of another rule has no round state yet; the exists check above
                    // refuses it, so an empty count only keeps this expression from erroring.
                    input: { $ifNull: ["$gameState.twentyq.asked", []] },
                    cond: {
                      $and: [
                        { $eq: ["$$this.by", username] },
                        { $ne: ["$$this.answer", SPENT] }
                      ]
                    }
                  }
                }
              },
              share
            ]
          }
        ]
      }
    },
    {
      $push: {
        "gameState.twentyq.asked": {
          by: username,
          text,
          norm,
          answer: null,
          at: now
        }
      },
      $set: { lastActivity: now }
    }
  );
}

// The slot just reserved, in the match and round it was reserved in.
const reserved = ({ lobbyId, gameState }, { username, norm }) => ({
  lobbyId,
  "gameState.startedAt": gameState.startedAt,
  "gameState.round": gameState.round,
  "gameState.twentyq.asked": {
    $elemMatch: { by: username, norm, answer: null }
  }
});

const fill = (lobby, slot, answer) =>
  writeLobby(reserved(lobby, slot), {
    $set: { "gameState.twentyq.asked.$.answer": answer }
  });

const release = (lobby, slot) =>
  writeLobby(reserved(lobby, slot), {
    $pull: {
      "gameState.twentyq.asked": { by: slot.username, answer: null }
    }
  });

// Why no slot was taken; a question already answered this round is answered again for nothing.
async function refuseQuestion(res, request, now) {
  const lobby = await read(request.lobbyId, request.username);
  const refused = await roundRefusal(lobby, request, now);
  if (refused) return res.status(refused[0]).json({ message: refused[1] });
  const { asked } = lobby.gameState.twentyq;
  const same = asked.find((q) => q.norm === request.norm);
  if (same?.answer) return res.status(200).json({ answer: same.answer });
  let message = "Wait for the answer to your last question.";
  if (same) message = "That question is already being answered.";
  else if (asked.length >= MAX_QUESTIONS)
    message = `All ${MAX_QUESTIONS} questions of this round are used.`;
  else {
    const share = fairShare(Object.keys(lobby.players).length);
    if (askedBy(asked, request.username) >= share)
      message = `You have used your ${share} questions of this round.`;
  }
  return res.status(409).json({ message });
}

// Asks the judge for the reserved slot. A call that gives no answer, however it fails, gives the
// slot back, so it is never counted.
async function answerSlot(lobby, slot, text) {
  let answer = null;
  try {
    const { promptDocs, round } = lobby.gameState;
    answer = await answerTo({ ...slot, meme: promptDocs[round - 1], text });
  } finally {
    const written = answer
      ? await fill(lobby, slot, answer)
      : await release(lobby, slot);
    // A round that has moved on took the slot with it.
    if (written) emitState(lobby.lobbyId, written);
  }
  return answer;
}

async function askQuestion(req, res) {
  try {
    const { lobbyId } = req.params;
    const { round, text } = req.body;
    const { username } = req.user;
    const now = new Date();
    const slot = { username, norm: questionKey(text) };
    const request = { ...slot, lobbyId, round, text };

    await releaseStale(lobbyId, now);
    const current = await read(lobbyId, username);
    if (!current) return await refuseQuestion(res, request, now);
    // The share is read here and counted again inside the write, so a join or a leave that
    // happens meanwhile moves it only for this one request; the pool's own cap stays exact.
    const share = fairShare(Object.keys(current.players).length);
    const lobby = await reserve(request, now, share);
    if (!lobby) return await refuseQuestion(res, request, now);
    emitState(lobbyId, lobby);
    const answer = await answerSlot(lobby, slot, text);
    if (!answer) {
      return res
        .status(503)
        .json({ message: "The judge is unavailable, try again." });
    }
    return res.status(200).json({ answer });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error asking the judge." });
  }
}

// Stores one guess: a right one solves the round with the questions unused at this moment, and it
// or the last guess locks the player in. It was judged against the meme of the match that started
// at `startedAt`. Typed text is data, never part of the pipeline.
function writeGuess(guess, correct, now) {
  const { lobbyId, username, round, text, startedAt } = guess;
  const mine = `gameState.twentyq.guesses.${username}`;
  const before = { $ifNull: [`$${mine}`, []] };
  const locked = `gameState.locked.${username}`;
  return writeLobby(
    {
      ...inRound(lobbyId, username, round, now),
      "gameState.startedAt": startedAt,
      [`${mine}.${MAX_GUESSES - 1}`]: { $exists: false }
    },
    [
      {
        $set: {
          [mine]: { $concatArrays: [before, [{ $literal: text }]] },
          [locked]: correct || {
            $gte: [{ $size: before }, MAX_GUESSES - 1]
          },
          // A wrong guess spends one of the shared questions, while any are left.
          "gameState.twentyq.asked": {
            $cond: [
              !correct && {
                $lt: [{ $size: "$gameState.twentyq.asked" }, MAX_QUESTIONS]
              },
              {
                $concatArrays: [
                  "$gameState.twentyq.asked",
                  [{ $literal: { by: username, text: null, answer: SPENT } }]
                ]
              },
              "$gameState.twentyq.asked"
            ]
          },
          ...(correct && {
            [`gameState.twentyq.solved.${username}`]: {
              left: {
                $subtract: [
                  MAX_QUESTIONS,
                  { $size: "$gameState.twentyq.asked" }
                ]
              }
            }
          }),
          lastActivity: now
        }
      }
    ]
  );
}

// Tells the player what they have guessed and the lobby that they did; the last player to finish
// closes the round.
async function announceGuess(lobby, username, now) {
  const own = ownSelection(lobby, username);
  getSocketIO().to(`user:${username}`).emit("ownSelection", own);
  await finishEarly(lobby, now);
  if (!canFinishEarly(lobby)) emitState(lobby.lobbyId, lobby);
  return own;
}

async function guessMeme(req, res) {
  try {
    const { lobbyId } = req.params;
    const { round, text } = req.body;
    const { username } = req.user;
    const now = new Date();

    await releaseStale(lobbyId, now);
    const current = await read(lobbyId, username);
    const refused = await roundRefusal(current, { username, round }, now);
    if (refused) return res.status(refused[0]).json({ message: refused[1] });
    const { promptDocs, startedAt } = current.gameState;
    const correct = isTheMeme(text, promptDocs[round - 1]);
    const lobby = await writeGuess(
      { lobbyId, username, round, text, startedAt },
      correct,
      now
    );
    if (!lobby) {
      return res
        .status(409)
        .json({ message: "You have no guesses left in this round." });
    }
    const own = await announceGuess(lobby, username, now);
    return res.status(200).json({
      correct,
      guessesLeft: MAX_GUESSES - own.guesses.length,
      ownSelection: own
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error taking the guess." });
  }
}

knowledgeRouter.post("/ask/:lobbyId", guards, askQuestion);
knowledgeRouter.post("/guess/:lobbyId", guards, guessMeme);
