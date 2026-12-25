import Lobby from "../../models/Lobby.js";
import { newRoomCode } from "../../game/roomCode.js";
import { NOT_SOLO } from "../../game/rules.js";
import { isDuplicateKey } from "../../utils/http.js";
import { schemas, validate } from "../../utils/validate.js";
import router from "./router.js";

// A taken code is drawn again. So many in a row means the draw itself is broken.
const CODE_ATTEMPTS = 5;

/** Stores `lobby` under a code no other lobby holds. False when no draw gave a free one. */
export async function insertWithCode(lobby) {
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    try {
      await Lobby.collection.insertOne({ ...lobby, code: newRoomCode() });
      return true;
    } catch (error) {
      // Any other duplicate (the host's) is the caller's to answer.
      if (!isDuplicateKey(error) || !error.keyPattern?.code) throw error;
    }
  }
  return false;
}

const codeGuards = [validate({ params: schemas.roomCode })];

// Turns a typed code into what an invite link carries; joining stays a request to the host.
router.get("/code/:code", codeGuards, async (req, res) => {
  try {
    const lobby = await Lobby.findOne(
      {
        // MongoDB uses the partial index only when the query repeats its $type filter.
        code: { $eq: req.params.code.toUpperCase(), $type: "string" },
        gameType: NOT_SOLO
      },
      { _id: 0, lobbyId: 1 }
    ).lean();
    if (!lobby)
      return res.status(404).json({ message: "No valid lobby found." });
    return res.status(200).json(lobby);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error finding lobby." });
  }
});
