import mongoose from "mongoose";

const lobbySchema = new mongoose.Schema(
  {
    lobbyId: { type: String, required: true, unique: true },
    host: { type: String, required: true, unique: true },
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
    status: {
      type: String,
      enum: ["waiting", "in-progress", "finished"],
      default: "waiting",
      required: true
    },
    gameSettings: {
      type: mongoose.Schema.Types.Mixed,
      default: {
        numQuestions: 10,
        timePerQuestion: 30,
        difficulty: 3, // 1-5 scale
        categories: [],
        publicVisible: true,
        name: "Lobby"
      },
      required: true
    },
    gameState: {
      type: mongoose.Schema.Types.Mixed,
      default: {
        currentQuestion: 0, // Waiting state
        questionIds: [], // Array of question ObjectIds
        question: null, // Question collection ObjectId
        playerStates: {}, // { playerId: { username: string, selectedOption: number, submitted: boolean, answerHistory: {[questionId]: "correct" | "wrong" | "missed"} } }
        answerRevealed: false,
        lastUpdate: Date.now()
      },
      required: true
    },
    chatMessages: [
      {
        sender: { type: String, required: true },
        message: { type: String, required: true },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    lastActivity: { type: Date, default: Date.now }
  },
  {
    timestamps: true
  }
);

// Finds the lobby a player is in by the player's name, which is a key of `players`.
lobbySchema.index({ "players.$**": 1 });

const Lobby = mongoose.model("Lobby", lobbySchema);

export default Lobby;
