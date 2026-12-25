import Lobby from "../../models/Lobby.js";
import { getSocketIO } from "../../socket.js";
import { draw } from "../../game/questionBank.js";
import { arm, emitState } from "../../game/clock.js";
import { PHASE, openedRound, transitionLobby } from "../../game/transition.js";
import { formatOf, modeOf } from "../../game/rules.js";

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

/** The reply that stops this player from starting the lobby, as [status, body], or null. */
function startRefusal(lobby, username, players) {
  if (lobby.gameState.phase !== PHASE.LOBBY) {
    return [409, { message: "Lobby has already started." }];
  }

  if (lobby.host !== username) {
    return [403, { message: "Only host can start the game." }];
  }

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

  return null;
}

// Opens round 1 with the drawn questions, or returns null when the lobby changed since it was read.
function openFirstRound(lobbyId, lobby, players, drawn) {
  const { questionIds, question, questionCategories } = drawn;
  const now = new Date();
  const fields = {
    questionIds,
    question,
    questionCategories,
    answers: {},
    locked: {},
    // Settlement pays this roster and keys the payout by the start, whoever is in the lobby at the end.
    startedAt: now,
    roster: players
  };

  // The questions were drawn for these settings and this roster of a waiting lobby; anything else
  // changed it since. The players are compared by count and membership, because a stored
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
        players.map((u) => [`players.${u}`, { $exists: true }])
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
        ...openedRound(now, lobby.gameSettings.timePerQuestion),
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
    const refusal = startRefusal(lobby, loggedInUser, players);
    if (refusal) {
      const [status, body] = refusal;
      return res.status(status).json(body);
    }

    // Configure game state
    const drawn = await draw({
      type: formatOf(lobby.gameType),
      count: lobby.gameSettings.numQuestions,
      difficulty: lobby.gameSettings.difficulty,
      categories: lobby.gameSettings.categories,
      community: lobby.gameSettings.community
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
