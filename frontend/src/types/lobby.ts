/** How a lobby scores; a lobby that stores none plays as points. */
export type Ruleset =
  "points" | "quickdraw" | "lives" | CrowdRuleset | "twentyq";
/** The rules played on open prompts instead of the question bank. */
export type CrowdRuleset = "rarehunt" | "crowdmatch";

export type Squad = "A" | "B";
export type Squads = Record<Squad, string[]>;
export type Averages = Partial<Record<Squad, number>>;

export type CrowdTier =
  "common" | "uncommon" | "rare" | "super_rare" | "krillion";

/** One answer of a closed prompt round; an answer not on the list has no tier. */
export interface CrowdRevealRow {
  name: string;
  tier: CrowdTier | null;
  points: number;
  players: string[];
}

/** A round of Meme 20 Questions, as every player may see it. */
export interface TwentyQState {
  // The shared log; an answer is null while the judge is asked, and "guess" marks a question a
  // wrong guess spent, which carries no text.
  asked: {
    by: string;
    text: string | null;
    answer: "yes" | "no" | "can't tell" | "guess" | null;
  }[];
  left: number;
  // The questions one player may ask: 20 divided by the players, never fewer than 3.
  share: number;
  // The questions each player has asked this round; a spent slot is not a question.
  askCounts: Record<string, number>;
  guessCounts: Record<string, number>;
  solved: Record<string, { left: number }>;
  // Sent once the round is closed.
  guesses?: Record<string, string[]>;
}

export interface GameSetting {
  ruleset?: Ruleset;
  // A versus lobby that plays in two teams.
  teams?: boolean;
  // Read only when the ruleset is lives.
  lives?: number;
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
  // Last Meme Standing: the lives left, whether the player is out, and the sudden-death marks.
  lives?: number;
  out?: boolean;
  suddenHistory?: { [questionNum: number]: string };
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
  // In Meme 20 Questions, the player's own guesses of the round.
  guesses?: string[];
}

// What a match did to one account's level.
export interface MatchXp {
  gained: number;
  level: number;
  xp: number;
  xpToNext: number;
  prestige: number;
  levelUps: number[];
  levelCoins: number;
}

// One player's line of the last finished match.
export interface MatchResult {
  score: number;
  accuracy: { correct: number; played: number };
  bestStreak: number;
  coins: number;
  // Sent where points alone do not decide the places.
  place?: number;
  // One mark per question, in order.
  rounds: ("right" | "wrong" | "none")[];
  // Set once the player has left the lobby; their line stays for the others.
  left?: boolean;
  // In a teams match: the player's team, its average and whether it won.
  team?: Squad;
  teamAverage?: number;
  teamWon?: boolean;
  // Left out for a guest, and for a player the reset did not credit.
  xp?: MatchXp;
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
  // Sent in a Quick Draw match only: the reading time before speed points count, null in a round
  // whose question is gone.
  readingMs?: number | null;
  // Sent in a Rare Hunt or Crowd Match match only, once a round is closed.
  reveal?: CrowdRevealRow[];
  // Sent in a Meme 20 Questions match only, while a match runs.
  twentyq?: TwentyQState;
  ownSelection?: OwnSelection;
  // The two teams of a running teams match, frozen at its start.
  squads?: Squads;
  // The reader's own team's lines, which the screen's session adds; no frame carries them.
  squadChat?: ChatMessage[];
  // Sent while the lobby waits after a match, by username.
  lastMatch?: Record<string, MatchResult>;
}
