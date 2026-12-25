export interface GameSetting {
  numQuestions: number;
  timePerQuestion: number;
  difficulty: number;
  categories?: string[];
  community?: boolean;
  name: string;
  publicVisible: boolean;
}

export interface ChatMessage {
  sender: string;
  message: string;
  timestamp?: string;
  // Set by the server on lines the game writes; lines stored without it are player lines.
  system?: boolean;
}

// The answer key and explanation are only sent once the round is revealed.
export interface ClassicQuestion {
  question: string;
  options: string[];
  correctOption?: number;
  explanation?: string;
  difficulty: number;
  category: string;
}

export interface KnowledgeQuestion {
  question: string;
  correctOption?: string;
  difficulty: number;
  createdBy?: string;
}

export interface PlayerState {
  score: number;
  answerHistory: { [questionNum: number]: string };
  ready?: boolean;
  absent?: boolean;
  // Add Time bought for this round, in ms (0 or 5000); it moves only this player's own cutoff.
  extraMs?: number;
  selectedOption?: number | string;
  correctScore?: number;
  streakBonus?: number;
  submitted?: boolean;
  // Sent at the reveal: how long the answer took, and whether a typed one was nearly right.
  answerTimeMs?: number;
  near?: boolean;
}

// What the server sends for a team game. A round's entry is `[status, votes]`; a round nobody answered has no votes.
export interface TeamStates {
  teamScore?: number;
  teamCorrectScore?: number;
  teamStreakBonus?: number;
  teamAnswerHistory?: Record<
    string,
    [status: string, votes?: Record<number, string[]>]
  >;
}

// The player's own pick for a round: the only pick the server sends before the reveal.
export interface OwnSelection {
  round: number;
  option: number | string | null;
  at: string | null;
  locked: boolean;
  // The server's write counter when it stored this: a higher one is the newer, which `at` cannot tell for a lock and an unlock.
  seq: number | null;
}

// One player's line of the last finished match.
export interface MatchResult {
  score: number;
  accuracy: { correct: number; played: number };
  bestStreak: number;
  coins: number;
  // One mark per question, in order.
  rounds: ("right" | "wrong" | "none")[];
  // Set once the player has left the lobby; their line stays for the others.
  left?: boolean;
}

export interface GameState {
  // Only grows: a frame whose counter is not newer than the applied one is old news.
  v?: number;
  currentQuestion: number;
  questionIds: string[];
  question: ClassicQuestion | KnowledgeQuestion;
  playerStates: Record<string, PlayerState>;
  answerRevealed: boolean;
  // Arrives as an ISO string.
  lastUpdate: Date | string;
  team?: TeamStates;
  // The server's schedule for the round: the base cutoff, the end of the intermission, and how
  // many players have locked in.
  deadlineAt?: string;
  intermissionEnd?: string | null;
  lockedCount?: number;
  ownSelection?: OwnSelection;
  // Sent while the lobby waits after a match, by username.
  lastMatch?: Record<string, MatchResult>;
}
