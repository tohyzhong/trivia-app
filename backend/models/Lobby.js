import mongoose from "mongoose";

const lobbySchema = new mongoose.Schema(
  {
    lobbyId: { type: String, required: true, unique: true },
    host: { type: String, required: true, unique: true },
    // What a player types to find the lobby; lobbies stored without one stay valid.
    code: { type: String },
    players: { type: mongoose.Schema.Types.Mixed },
    gameType: {
      type: String,
      enum: [
        "solo-classic",
        "solo-knowledge",
        "coop-classic",
        "coop-knowledge",
        "versus-classic",
        "versus-knowledge"
      ],
      required: true
    },
    // Pending join requests, { username: { profilePicture, level, prestige, equipped } }.
    joinRequests: { type: mongoose.Schema.Types.Mixed },
    // Derived from gameState.phase (LOBBY is "waiting", every other phase "in-progress") for the
    // screens and the lobby list that read it.
    status: {
      type: String,
      enum: ["waiting", "in-progress"],
      default: "waiting",
      required: true
    },
    gameSettings: { type: mongoose.Schema.Types.Mixed },
    // Set on a guest's lobby: its match is kept nowhere (no coins, history, statistics or tally).
    guest: { type: Boolean },
    // phase (LOBBY | OPEN | CLOSED) and round decide what a request may do; v counts the writes.
    // An open round opened at lastUpdate, takes answers until deadlineAt (plus a grace) and is
    // closed by the server at closeAt; a closed round opens the next one at intermissionEnd.
    // answers is { username: { option, at, near } } for the open or just closed round (near is set
    // at the close, for typed answers); roster is the usernames that were in the lobby at the
    // start. locked is { username: boolean } for the open round: a locked answer cannot change
    // until it is unlocked, and the round closes once every player present is locked in.
    // currentQuestion and answerRevealed are derived from phase and round for the screens that
    // read them. playerStates is { username: { score, correctScore, streakBonus, answerHistory,
    // powerups, ready, absent } }. lastMatch is { username: { score, accuracy, bestStreak, coins,
    // rounds, left } } from the end of a match to the start of the next; left marks a player who is
    // no longer in the lobby.
    gameState: { type: mongoose.Schema.Types.Mixed },
    chatMessages: [
      {
        sender: { type: String, required: true },
        message: { type: String, required: true },
        // Set only on lines the game writes; stored lines without it are player lines.
        system: { type: Boolean },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    // When each player's "connected" line was last added, so a reconnect cannot flood the chat.
    connectAnnounced: { type: Object, default: undefined },
    lastActivity: { type: Date, default: Date.now }
  },
  {
    timestamps: true
  }
);

lobbySchema.index(
  { code: 1 },
  { unique: true, partialFilterExpression: { code: { $type: "string" } } }
);

// Finds the lobby a player is in by the player's name, which is a key of `players`.
lobbySchema.index({ "players.$**": 1 });

// The sweep that closes due rounds and opens the next ones reads these.
lobbySchema.index({ "gameState.phase": 1, "gameState.closeAt": 1 });
lobbySchema.index({ "gameState.phase": 1, "gameState.intermissionEnd": 1 });

const Lobby = mongoose.model("Lobby", lobbySchema);

// A running or finished match (any phase but the waiting lobby) still reads its questions.
export const IN_A_MATCH = { "gameState.phase": { $ne: "LOBBY" } };

/** The ids of the questions that matches hold. */
export const heldQuestionIds = (session) =>
  Lobby.distinct("gameState.questionIds", IN_A_MATCH).session(session);

export default Lobby;
