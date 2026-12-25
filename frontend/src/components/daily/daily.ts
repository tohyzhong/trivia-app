/** The server's reply for a day's puzzle; `answer` and `share` only come once it is finished. */
export interface DailyReply {
  date: string;
  number: number;
  status: "playing" | "won" | "lost";
  guesses: { text: string; near: boolean }[];
  /** The most revealed picture the player may fetch. */
  stage: number;
  answer?: string;
  share?: string;
  /** The account's record; a guest has none. */
  daily?: {
    streak: number;
    best: number;
    played: number;
    won: number;
    dist: number[];
  };
}

export const MAX_GUESSES = 6;

/** How a guess did, as a mark and a word so colour is never the only cue. */
export const verdictOf = (reply: DailyReply, index: number) => {
  if (reply.status === "won" && index === reply.guesses.length - 1)
    return { kind: "daily-right", mark: "✓", word: "right" };
  return reply.guesses[index].near
    ? { kind: "daily-near", mark: "≈", word: "close" }
    : { kind: "daily-wrong", mark: "✗", word: "wrong" };
};
