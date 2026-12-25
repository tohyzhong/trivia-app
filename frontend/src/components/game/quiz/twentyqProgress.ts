import type { GameState } from "../../../types/lobby";
import { TWENTYQ_GUESSES } from "../gamelobby/gameRules";

/** What the score list says of each player in an open round: guesses used, or solved. */
export function twentyqProgress({
  twentyq,
  answerRevealed,
  playerStates
}: GameState) {
  if (!twentyq || answerRevealed) return undefined;
  return Object.fromEntries(
    Object.keys(playerStates).map((name) => [
      name,
      twentyq.solved[name]
        ? `✓ ${twentyq.solved[name].left} left`
        : `${twentyq.guessCounts[name] ?? 0} / ${TWENTYQ_GUESSES}`
    ])
  );
}
