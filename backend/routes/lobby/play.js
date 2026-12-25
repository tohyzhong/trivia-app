import { z } from "zod";
import Lobby from "../../models/Lobby.js";
import { getSocketIO } from "../../socket.js";
import { schemas, validate } from "../../utils/validate.js";
import { answerCutoff, usePowerup } from "../../game/powerups.js";
import { ownSelection } from "../../game/publicState.js";
import { emitState, tryTick } from "../../game/clock.js";
import { PHASE, writeLobby } from "../../game/transition.js";
import { formatOf } from "../../game/rules.js";
import { OUT_MESSAGE, isOut } from "../../game/lives.js";
import { ANSWERED_LOBBIES } from "../../game/rulesets.js";
import { playsMemes } from "../../game/twentyq.js";
import { addRoundRoutes } from "../round.js";
import { startLobby } from "./start.js";
import router, { knowledgeRouter } from "./router.js";
import { GAME_TYPE_OF } from "./shared.js";
import { suggestAnswerNames } from "../../game/answerSearch.js";
import { clientKey, limiter } from "../../utils/limits.js";
import { emitChat } from "../../game/roomEmits.js";
import { boundedChatPush, systemLine } from "../../game/chat.js";

addRoundRoutes(router);

const powerupGuards = [validate({ body: schemas.powerup })];

router.post("/startlobby/:lobbyId", startLobby);

/**
 * Stores a player's answer for the open round in one conditional update and returns the updated
 * lobby, or null when the lobby cannot take it. Sending the stored option again changes nothing,
 * so the first time of an answer is kept.
 */
function recordAnswer({ lobbyId, username, round, option }, at) {
  const filter = {
    lobbyId,
    ...ANSWERED_LOBBIES,
    "gameState.phase": PHASE.OPEN,
    gameType:
      GAME_TYPE_OF[typeof option === "number" ? "classic" : "knowledge"],
    [`players.${username}`]: { $exists: true },
    [`gameState.answers.${username}.option`]: { $ne: option },
    // An answer after the player's own cutoff (the deadline, the grace and that player's Add Time) is late.
    $expr: { $gt: [answerCutoff(username), at] },
    // A locked answer stays until its player unlocks it.
    [`gameState.locked.${username}`]: { $ne: true },
    [`gameState.playerStates.${username}.out`]: { $ne: true }
  };
  // Clients older than the round number answer for the round that is open.
  if (round !== undefined) filter["gameState.round"] = round;

  return writeLobby(filter, {
    $set: {
      [`gameState.answers.${username}`]: { option, at },
      lastActivity: at
    }
  });
}

// The 409 for a different option sent to a closed round, after time is up or to a locked answer;
// a late one also closes a round whose timer was lost.
async function refuseChange(lobby, lobbyId, locked) {
  const { phase, closeAt } = lobby.gameState;
  if (locked && phase === PHASE.OPEN && new Date(closeAt) > new Date()) {
    return "Unlock your answer to change it.";
  }
  if (phase === PHASE.OPEN) await tryTick(lobbyId);
  return phase === PHASE.CLOSED ? "The round is over." : "Time is up.";
}

/** Answers why recordAnswer stored nothing; the same option as the stored one is not a failure. */
async function rejectAnswer(res, { lobbyId, username, round, option }) {
  const lobby = await Lobby.collection.findOne(
    { lobbyId, [`players.${username}`]: { $exists: true } },
    {
      projection: {
        gameType: 1,
        gameSettings: 1,
        "gameState.phase": 1,
        "gameState.round": 1,
        "gameState.closeAt": 1,
        [`gameState.answers.${username}`]: 1,
        [`gameState.locked.${username}`]: 1,
        [`gameState.playerStates.${username}.out`]: 1,
        // The write counter orders this reply against the confirmations the client already has.
        "gameState.v": 1
      }
    }
  );
  if (!lobby) {
    return res.status(404).json({ message: "Lobby or player not found." });
  }
  if (
    (formatOf(lobby.gameType) === "classic") !==
    (typeof option === "number")
  ) {
    return res.status(400).json({ message: "Invalid answer." });
  }
  if (lobby.gameState.phase === PHASE.LOBBY) {
    return res.status(409).json({ message: "The game has not started." });
  }
  if (playsMemes(lobby)) {
    return res.status(409).json({ message: "Name the meme with Guess." });
  }
  if (round !== undefined && round !== lobby.gameState.round) {
    return res.status(409).json({ message: "That round is over." });
  }
  const own = ownSelection(lobby, username);
  if (own.option === option) {
    return res
      .status(200)
      .json({ message: "Answer already recorded.", ownSelection: own });
  }
  const message = isOut(lobby, username)
    ? OUT_MESSAGE
    : await refuseChange(lobby, lobbyId, own.locked);
  return res.status(409).json({ message });
}

const submitGuards = [validate({ body: schemas.submit })];

router.post("/submit/:lobbyId", submitGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { round, option } = req.body;
    const username = req.user.username;
    const timeNow = new Date();

    const lobby = await recordAnswer(
      { lobbyId, username, round, option },
      timeNow
    );
    if (!lobby) {
      return await rejectAnswer(res, { lobbyId, username, round, option });
    }

    const own = ownSelection(lobby, username);
    getSocketIO().to(`user:${username}`).emit("ownSelection", own);
    // The round closes when every player present has locked in, or at its close time.
    emitState(lobbyId, lobby);
    return res.status(200).json({
      message: "Option submitted. Waiting for others.",
      ownSelection: own
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error submitting answer." });
  }
});

// Tells the lobby's players that a power-up was used: a chat line, and the clock for Add Time.
async function announcePowerup(lobbyId, username, powerupName) {
  const timeNow = new Date();
  const updatedLobby = await writeLobby(
    { lobbyId },
    {
      $set: { lastActivity: timeNow },
      $push: {
        chatMessages: boundedChatPush(
          systemLine(`${username} used ${powerupName}.`, timeNow)
        )
      }
    }
  );
  if (!updatedLobby) return;
  if (powerupName === "Add Time") {
    emitState(lobbyId, updatedLobby);
  }
  emitChat(lobbyId, updatedLobby);
}

router.post("/use-powerup/:lobbyId", powerupGuards, async (req, res) => {
  const { lobbyId } = req.params;
  try {
    const { powerupName } = req.body;
    const username = req.user.username;

    const lobby = await Lobby.findOne({ lobbyId }).lean();

    if (!lobby) {
      return res.status(404).json({ message: "Lobby not found." });
    }

    if (lobby.gameState.phase === PHASE.LOBBY) {
      return res.status(409).json({ message: "The lobby is not in a match." });
    }

    if (!Object.hasOwn(lobby.players, username)) {
      return res.status(404).json({ message: "Player not in game." });
    }

    if (lobby.gameState.phase !== PHASE.OPEN) {
      return res.status(400).json({
        message: "You cannot use powerups after the round has ended."
      });
    }

    const used = await usePowerup(lobby, username, powerupName);
    if (used.status !== 200) {
      return res.status(used.status).json(used.body);
    }

    // The players hear of it only now that the power-up is paid for and applied; failing to tell
    // them does not undo it, so the player still gets the answer (the hint is only in it).
    await announcePowerup(lobbyId, username, powerupName).catch((error) =>
      console.error("Could not announce a power-up", error)
    );

    res.json(used.body);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error using powerup." });
  }
});

// A player can type quickly, but never faster than the client's own pause between searches.
const searchGuards = [
  limiter({
    name: "answer-search",
    limit: 120,
    windowMs: 60_000,
    // A guest can take a new name at will, so guests are counted by address.
    key: (req) => (req.user.guest ? clientKey(req.ip) : req.user.username)
  }),
  validate({ query: z.strictObject({ q: z.string().max(100) }) })
];

// Names a player may type as an answer. It takes no lobby, so it cannot say which name is right.
knowledgeRouter.get("/search", searchGuards, async (req, res) => {
  try {
    return res.status(200).json(await suggestAnswerNames(req.query.q));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching searches" });
  }
});
