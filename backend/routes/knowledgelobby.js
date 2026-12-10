import { knowledgeRouter as router } from "./lobby/router.js";
import { z } from "zod";
import { suggestAnswerNames } from "../game/answerSearch.js";
import { saveSettings } from "./lobby.js";
import { clientKey, limiter } from "../utils/limits.js";
import { schemas, validate } from "../utils/validate.js";

// Use /api/knowledgelobby/*

// A player can type quickly, but never faster than the client's own pause between searches.
const searchGuards = [
  limiter({
    name: "answer-search",
    limit: 120,
    windowMs: 60_000,
    key: (req) => req.user?.username ?? clientKey(req.ip)
  }),
  validate({ query: z.strictObject({ q: z.string().max(100) }) })
];

// Settings updates for knowledge mode
router.post(
  "/updateSettings/:lobbyId",
  [validate({ body: schemas.knowledgeSettings })],
  saveSettings
);

// Names a player may type as an answer. It takes no lobby, so it cannot say which name is right.
router.get("/search", searchGuards, async (req, res) => {
  try {
    return res.status(200).json(await suggestAnswerNames(req.query.q));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching searches" });
  }
});

export default router;
