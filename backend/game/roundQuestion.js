// @ts-check
// What a round opens with: the question of the round's index, read from the source the lobby's
// ruleset names. The driver, not the model, reads a question: the lobby stores it as the bank
// holds it.
import { promptQuestion } from "./crowd.js";
import { MODELS } from "./questionBank.js";
import { formatOf } from "./rules.js";
import { rulesetOf, sourceOf } from "./rulesets.js";
import { memeQuestion } from "./twentyq.js";

/** Whether the lobby's rounds are answered on open prompts.
 * @param {any} lobby */
export const playsPrompts = (lobby) => sourceOf(rulesetOf(lobby)) === "prompts";

/**
 * The question a round at `index` plays, from the copies the match started with.
 * @param {any} lobby
 * @param {number} index
 */
export function questionOfRound(lobby, index) {
  const { promptDocs = [], questionIds } = lobby.gameState;
  if (playsPrompts(lobby)) return promptQuestion(promptDocs[index]);
  if (sourceOf(rulesetOf(lobby)) === "memes")
    return memeQuestion(promptDocs[index]);
  return MODELS[
    /** @type {"classic" | "knowledge"} */ (formatOf(lobby.gameType))
  ].collection.findOne({
    _id: questionIds[index]
  });
}
