// A player may answer, and an answer still scores, for the round's time limit plus this grace.
export const ANSWER_GRACE_SECONDS = 5;

const FULL_SCORE_SECONDS = 3;
const FULL_SCORE = 100;
const SLOWEST_SCORE = 40;
const DECAY = 0.8;

/**
 * Points for a correct answer given `timeElapsed` seconds after the round opened: the full score
 * within the first seconds, falling to the slowest score at the time limit, nothing once the grace
 * has passed. A Double Points power-up doubles it.
 */
export function answerScore(timeElapsed, timeLimit, doublePoints) {
  let score = 0;
  if (timeElapsed <= FULL_SCORE_SECONDS) {
    score = FULL_SCORE;
  } else if (timeElapsed <= timeLimit + ANSWER_GRACE_SECONDS) {
    const share =
      (timeElapsed - FULL_SCORE_SECONDS) / (timeLimit - FULL_SCORE_SECONDS);
    score = Math.max(
      SLOWEST_SCORE,
      Math.round(FULL_SCORE * Math.exp(-DECAY * share))
    );
  }
  return doublePoints ? 2 * score : score;
}
