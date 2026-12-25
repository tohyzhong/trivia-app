import Lobby from "../../models/Lobby.js";
import { getSocketIO } from "../../socket.js";
import { draw } from "../../game/questionBank.js";
import { arm, emitState } from "../../game/clock.js";
import { PHASE, openedRound, transitionLobby } from "../../game/transition.js";
import { formatOf, modeOf } from "../../game/rules.js";
import {
  UNFIT_MESSAGE,
  rulesetFits,
  rulesetOf,
  sourceOf
} from "../../game/rulesets.js";
import { readingFields } from "../../game/quickDraw.js";
import { squadRefusal, squadsOf } from "../../game/squads.js";
import { openingLives } from "../../game/lives.js";
import { freshRound, playsMemes, roundSeconds } from "../../game/twentyq.js";
import { memeModeRefusal } from "../../game/twentyqJudge.js";

// The player's lobby with the accounts of its game-banned players, or undefined.
async function findStartingLobby(lobbyId, username) {
  const [lobby] = await Lobby.collection
    .aggregate([
      { $match: { lobbyId, [`players.${username}`]: { $exists: true } } },
      {
        $lookup: {
          from: "users",
          let: { playerUsernames: { $objectToArray: "$players" } },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: [
                        "$username",
                        {
                          $map: {
                            input: "$$playerUsernames",
                            as: "p",
                            in: "$$p.k"
                          }
                        }
                      ]
                    },
                    { $eq: ["$gameBan", true] }
                  ]
                }
              }
            },
            { $project: { username: 1 } }
          ],
          as: "bannedPlayers"
        }
      }
    ])
    .toArray();
  return lobby;
}

/**
 * The settings part of a start refusal: the mode must fit the lobby type, and the meme modes need
 * their judge.
 * @param {{ gameType: string, gameSettings: object }} lobby
 * @param {boolean} guest
 */
function settingsRefusal(lobby, guest) {
  if (!rulesetFits(lobby.gameType, lobby.gameSettings)) {
    return [409, { message: UNFIT_MESSAGE }];
  }
  return memeModeRefusal(lobby.gameSettings, guest);
}

/** The reply that stops this player from starting the lobby, as [status, body], or null. */
function startRefusal(lobby, { username, guest }, players) {
  if (lobby.gameState.phase !== PHASE.LOBBY) {
    return [409, { message: "Lobby has already started." }];
  }

  if (lobby.host !== username) {
    return [403, { message: "Only host can start the game." }];
  }

  const refusedMode = settingsRefusal(lobby, guest);
  if (refusedMode) return refusedMode;

  if (lobby.bannedPlayers.length > 0) {
    return [
      403,
      {
        message: "One or more players are banned from playing.",
        bannedPlayers: lobby.bannedPlayers.map((u) => u.username)
      }
    ];
  }

  const readyCount = players.filter((u) => lobby.players[u].ready).length;

  if (readyCount / players.length < 0.5)
    return [403, { message: "At least 50% must be ready to start." }];

  if (modeOf(lobby.gameType) !== "solo" && players.length <= 1)
    return [
      403,
      { message: "You can't start a multiplayer game with only 1 player." }
    ];

  const teamless = lobby.gameSettings.teams && squadRefusal(lobby.players);
  return teamless ? [403, { message: teamless }] : null;
}

// Opens round 1 with the drawn questions, or returns null when the lobby changed since it was read.
function openFirstRound(lobbyId, lobby, players, drawn) {
  const { questionIds, question, questionCategories, promptDocs } = drawn;
  const now = new Date();
  const teams = Boolean(lobby.gameSettings.teams);
  const fields = {
    ...(teams && { squads: squadsOf(lobby.players, players) }),
    questionIds,
    question,
    questionCategories,
    answers: {},
    locked: {},
    // Settlement pays this roster and keys the payout by the start, whoever is in the lobby at the end.
    startedAt: now,
    roster: players,
    ...(promptDocs && { promptDocs })
  };

  // The questions were drawn for these settings and this roster of a waiting lobby; anything else
  // changed it since, a player moving to the other team included. The players are compared by
  // count and membership, because a stored
  // document only equals another with its fields in the same order.
  return transitionLobby(
    lobbyId,
    {
      phase: PHASE.LOBBY,
      round: 0,
      gameSettings: lobby.gameSettings,
      $expr: {
        $eq: [{ $size: { $objectToArray: "$players" } }, players.length]
      },
      ...Object.fromEntries(
        players.map((u) =>
          teams
            ? [`players.${u}.team`, lobby.players[u].team]
            : [`players.${u}`, { $exists: true }]
        )
      )
    },
    { phase: PHASE.OPEN, round: 1 },
    {
      $set: {
        ...Object.fromEntries(
          Object.entries(fields).map(([key, value]) => [
            `gameState.${key}`,
            value
          ])
        ),
        ...openedRound(now, roundSeconds(lobby)),
        ...readingFields(lobby, question),
        ...openingLives(lobby, players),
        ...(playsMemes(lobby) && freshRound()),
        lastActivity: now
      },
      $unset: { "gameState.lastMatch": "" }
    }
  );
}

export async function startLobby(req, res) {
  try {
    const { lobbyId } = req.params;
    const loggedInUser = req.user.username;

    const lobby = await findStartingLobby(lobbyId, loggedInUser);
    if (!lobby) {
      return res.status(404).json({ message: "Lobby not found" });
    }

    const players = Object.keys(lobby.players);
    const refusal = startRefusal(lobby, req.user, players);
    if (refusal) {
      const [status, body] = refusal;
      return res.status(status).json(body);
    }

    // Configure game state
    const source = sourceOf(rulesetOf(lobby));
    const drawn = await draw({
      type: source === "bank" ? formatOf(lobby.gameType) : source,
      count: lobby.gameSettings.numQuestions,
      difficulty: lobby.gameSettings.difficulty,
      categories: lobby.gameSettings.categories,
      community: lobby.gameSettings.community,
      // This lobby's previous match showed its memes; this one draws others while any are left.
      ...(source === "memes" && { except: lobby.gameState.lastPrompts })
    });
    const { length } = drawn.questionIds;

    if (length < lobby.gameSettings.numQuestions)
      return res.status(409).json({
        message: `Error starting lobby. There ${length === 0 ? "are no questions available." : length === 1 ? "is only 1 question available." : "are only " + length + " questions available."} `
      });

    const started = await openFirstRound(lobbyId, lobby, players, drawn);
    if (!started) {
      return res.status(409).json({
        message: "The lobby changed while it was starting. Try again."
      });
    }
    arm(started);

    // Notify players in the lobby
    getSocketIO().to(lobbyId).emit("updateStatus", { status: "in-progress" });
    emitState(lobbyId, started);

    return res.status(200).json({ message: "Lobby started." });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error starting lobby." });
  }
}
