import type { CrowdRuleset, CrowdTier, Ruleset } from "../../../types/lobby";

// How a round is scored. These mirror the server's scoring rules (`backend/game/rules.js`), which decide the
// points; the rules text shown to players is generated from them so it cannot drift from one copy.
export const FAST_ANSWER_SECONDS = 3;
export const MAX_ANSWER_POINTS = 100;
export const MIN_ANSWER_POINTS = 40;
export const STREAK_POINTS = 10;
export const STREAK_ROUNDS = 5;
export const POINTS_PER_COIN = 100;

// Quick Draw, mirroring the server (`backend/game/quickDraw.js`).
export const QUICKDRAW_BASE_POINTS = 300;
export const QUICKDRAW_SPEED_POINTS = 500;
export const QUICKDRAW_RANK_POINTS = 200;
export const QUICKDRAW_MIN_READING_SECONDS = 2;
export const QUICKDRAW_MAX_READING_SECONDS = 5;
export const QUICKDRAW_PICTURE_READING_SECONDS = 2;
export const QUICKDRAW_COIN_DIVISOR = 6;

// Rare Hunt and Crowd Match, mirroring the server (`backend/game/crowd.js`).
export const CROWD_TIER_NAMES: Record<CrowdTier, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  super_rare: "Super rare",
  krillion: "One in a krillion"
};
export const CROWD_POINTS: Record<CrowdRuleset, Record<CrowdTier, number>> = {
  rarehunt: {
    common: 10,
    uncommon: 30,
    rare: 60,
    super_rare: 100,
    krillion: 200
  },
  crowdmatch: {
    common: 100,
    uncommon: 75,
    rare: 50,
    super_rare: 25,
    krillion: 10
  }
};
/** The longest answer the server takes. */
export const CROWD_ANSWER_MAX = 100;
export const CROWD_HINTS: Record<CrowdRuleset, string> = {
  rarehunt: "The rarer your answer, the more it scores.",
  crowdmatch: "The more common your answer's tier, the more it scores."
};

export const isCrowd = (ruleset?: Ruleset): ruleset is CrowdRuleset =>
  ruleset === "rarehunt" || ruleset === "crowdmatch";

// Meme 20 Questions, mirroring the server (`backend/game/twentyq.js`).
export const TWENTYQ_QUESTIONS = 20;
export const TWENTYQ_GUESSES = 3;
export const TWENTYQ_ROUND_SECONDS = 120;
/** The longest question or guess the server takes. */
export const TWENTYQ_MAX_LENGTH = 100;

export const RULESET_OPTIONS: {
  value: Ruleset;
  name: string;
  line: string;
}[] = [
  { value: "points", name: "Points", line: "Speed and streak points." },
  {
    value: "quickdraw",
    name: "Quick Draw",
    line: "The fastest correct answer wins most."
  },
  {
    value: "lives",
    name: "Last Meme Standing",
    line: "A wrong answer costs a life."
  },
  {
    value: "rarehunt",
    name: "Rare Hunt",
    line: "Rarer answers to a prompt score more."
  },
  {
    value: "crowdmatch",
    name: "Crowd Match",
    line: "Popular answers to a prompt score more."
  },
  {
    value: "twentyq",
    name: "Meme 20 Questions",
    line: "Ask yes or no questions, then name the hidden meme."
  }
];

/** The scorings a lobby type can play, mirroring the server's `rulesetFits`. */
export const rulesetsFor = (lobbyType: string, teams = false) => {
  const [mode, format] = lobbyType.split("-");
  return RULESET_OPTIONS.filter(({ value }) => {
    if (teams)
      return mode === "versus" && (value === "points" || value === "quickdraw");
    if (value === "lives") return mode === "versus";
    if (value === "quickdraw") return mode !== "coop";
    if (isCrowd(value) || value === "twentyq")
      return format === "knowledge" && mode !== "coop";
    return true;
  });
};

export const rulesetName = (ruleset: Ruleset = "points") =>
  // A value saved by a newer build reads as stored.
  RULESET_OPTIONS.find((option) => option.value === ruleset)?.name ?? ruleset;

/**
 * The server's wording (`backend/game/rulesets.js`) for a scoring choice this type of lobby cannot
 * play, mirrored for a refusal that brings none.
 */
export const UNFIT_MESSAGE = "This mode does not fit that lobby type.";

interface GameDescription {
  title: string;
  rules: string[];
  leaderboard: string;
  history: string;
  coins: string;
}

const MODES = {
  solo: {
    label: "Solo",
    classic: "Classic MCQ with 4 options",
    knowledge: "Test your knowledge in an open-ended solo challenge"
  },
  coop: {
    label: "Co-op",
    classic: "4 option MCQ with friends",
    knowledge: "Collaborate with friends in an open-ended challenge"
  },
  versus: {
    label: "Versus",
    classic: "Battle against other players",
    knowledge: "Compete against other players in an open-ended battle"
  }
} as const;

const FORMATS = {
  classic: { label: "Classic", answer: "Select the correct option" },
  knowledge: { label: "Knowledge", answer: "Enter your answer" }
} as const;

type Mode = keyof typeof MODES;
type Format = keyof typeof FORMATS;

const scoring = [
  `Answer as fast as possible: an answer within ${FAST_ANSWER_SECONDS} seconds earns the full ${MAX_ANSWER_POINTS} points, and the points fall as time passes`,
  `The lowest score for a correct answer is ${MIN_ANSWER_POINTS}`,
  `Each correct round in a row just before this one (up to ${STREAK_ROUNDS}) adds ${STREAK_POINTS} bonus points (${STREAK_POINTS} - ${STREAK_POINTS * STREAK_ROUNDS})`,
  "Stats and coins are credited when the match ends"
];

// What replaces the Points scoring lines in Quick Draw.
const quickDrawScoring = (mode: Mode) => [
  `A correct answer earns ${QUICKDRAW_BASE_POINTS} points, plus up to ${QUICKDRAW_SPEED_POINTS} for speed; a wrong or missing answer earns nothing, and there is no streak bonus`,
  `Speed counts from the end of the reading time: ${QUICKDRAW_MIN_READING_SECONDS} to ${QUICKDRAW_MAX_READING_SECONDS} seconds by the length of the question, and ${QUICKDRAW_PICTURE_READING_SECONDS} seconds for a picture question`,
  ...(mode === "solo"
    ? []
    : [
        `Beating the other correct players earns up to ${QUICKDRAW_RANK_POINTS} more: the fastest gets ${QUICKDRAW_RANK_POINTS}, the slowest nothing`
      ]),
  "Double Points cannot be used",
  "Stats and coins are credited when the match ends"
];

const QUICK_DRAW_COINS = `1 coin for every ${POINTS_PER_COIN * QUICKDRAW_COIN_DIVISOR} points of your score, not counting the points for beating others`;

// What replaces the Points scoring lines on open prompts.
const crowdScoring = (ruleset: CrowdRuleset) => {
  const points = Object.entries(CROWD_POINTS[ruleset])
    .map(
      ([tier, value]) =>
        `${CROWD_TIER_NAMES[tier as CrowdTier].toLowerCase()} ${value}`
    )
    .join(", ");
  return [
    "Each prompt has a fixed list of accepted answers, each in a rarity tier",
    `A listed answer earns its tier's points: ${points}`,
    "An answer not on the list earns nothing; there is no speed or streak bonus",
    "What the players of this lobby answer changes no one's points",
    "Double Points and Hint Boost cannot be used",
    "Coins are credited when the match ends"
  ];
};

// Quick Draw scores are on another scale, so no leaderboard adds them.
const QUICK_DRAW_LEADERBOARD: Record<Mode, string> = {
  solo: "Every question you answered",
  coop: "Every question you answered",
  versus: "Every question you answered, and a win for the top half"
};

const MODE_RULES: Record<Mode, string[]> = {
  solo: [],
  coop: [
    "Every player gets one vote for their preferred answer: the team's answer is the one with the most votes",
    'If answers tie for the most votes, the round counts as "Correct" when the correct answer is one of them',
    "Teammates earn no points of their own: the team is scored once per round"
  ],
  versus: [
    "The top half of players by score win; a player with no score never wins",
    "A win counts on the leaderboard's Wins only when at least one opponent answered at least half of the questions",
    "A win stops counting once you have 3 counted wins that day (UTC) against every opponent who played in it; coins and points are not affected"
  ]
};

const LEADERBOARD: Record<Mode, string> = {
  solo: "Your score, and every question you answered",
  coop: "Your share of the team score (team score ÷ players still in the game when it ends; a player who leaves earns no share), and every question you answered",
  versus:
    "Your score and every question you answered, and a win for the top half when it counts"
};

// In teams, which only a versus lobby has, the team wins rather than the top half of players.
const TEAM_WIN_RULE =
  "The team with the higher average score wins; a player who left still counts in it, and a member's win counts only if they scored and answered at least half of the questions";

const rulesOf = (mode: Mode, teams: boolean) =>
  teams && mode === "versus"
    ? [TEAM_WIN_RULE, ...MODE_RULES.versus.slice(1)]
    : MODE_RULES[mode];

const HISTORY: Record<Mode, string> = {
  solo: "Answer history, category breakdown, score, number correct",
  coop: "Your answer history, the team's answer history, category breakdown, score, number correct",
  versus:
    "Your answer history, category breakdown, score, number correct, your placing"
};

const COINS: Record<Mode, string> = {
  solo: `1 coin for every ${POINTS_PER_COIN} points of your score`,
  coop: `1 coin for every ${POINTS_PER_COIN} points of your share of the team score`,
  versus: `1 coin for every ${POINTS_PER_COIN} points of your score`
};

const LIVES_RULES = [
  "Everyone starts with the lives the host set (1 to 5). When somebody answers correctly, every player still in who did not loses one life; when nobody is right, nobody loses one",
  "With no lives left you are out: you can watch and chat",
  "If two or more are still in after the last question, sudden death follows: when somebody is right, everyone who is not goes out, for at most 5 questions, which pay no points or coins and take no Double Points; then those still in share first place",
  "The last one standing wins; a player with no score never wins",
  "A win counts on the leaderboard's Wins only when the match ran at least 3 questions and at least one opponent answered at least half of them, at least 2",
  MODE_RULES.versus[2]
];

// What replaces the Points scoring lines when a meme is hidden.
const twentyqScoring = [
  `Each round hides one meme for ${TWENTYQ_ROUND_SECONDS} seconds: the lobby shares ${TWENTYQ_QUESTIONS} yes or no questions, which an AI judge answers`,
  `Each player may ask at most their share of them: ${TWENTYQ_QUESTIONS} divided by the players, never fewer than 3`,
  `Every player has ${TWENTYQ_GUESSES} guesses a round; a right one scores 100 + 5 for each question still unused`,
  "A wrong guess uses up one of the lobby's questions; there is no speed or streak bonus",
  "Power-ups cannot be used",
  "Coins are credited when the match ends"
];
const NO_LEADERBOARD = "Nothing: this mode adds to no leaderboard";

// What a rule replaces in the description: its scoring lines, leaderboard and coins.
function scoringOf(mode: Mode, ruleset: Ruleset) {
  if (isCrowd(ruleset)) {
    return {
      lines: crowdScoring(ruleset),
      leaderboard: NO_LEADERBOARD,
      coins: COINS[mode]
    };
  }
  if (ruleset === "twentyq") {
    return {
      lines: twentyqScoring,
      leaderboard: NO_LEADERBOARD,
      coins: COINS[mode]
    };
  }
  if (ruleset === "quickdraw") {
    return {
      lines: quickDrawScoring(mode),
      leaderboard: QUICK_DRAW_LEADERBOARD[mode],
      coins: QUICK_DRAW_COINS
    };
  }
  if (ruleset === "lives") {
    return {
      lines: [...scoring, ...LIVES_RULES],
      leaderboard:
        "Your score and every question you answered, and a win for the last one standing when it counts",
      coins: COINS[mode]
    };
  }
  return { lines: scoring, leaderboard: LEADERBOARD[mode], coins: COINS[mode] };
}

// In teams, which only a versus lobby has and a lives lobby cannot, the team's win rule takes
// the versus one's place; lives carries its own win rule already.
const modeRules = (ruleset: Ruleset, mode: Mode, teams: boolean) =>
  ruleset === "lives" ? [] : teams ? rulesOf(mode, true) : MODE_RULES[mode];

/** The rules, stats and coins text of a game type such as "coop-knowledge"; null for an unknown type. */
export function gameDescription(
  gameType: string,
  ruleset: Ruleset = "points",
  teams = false
): GameDescription | null {
  const [mode, format] = gameType.split("-");
  if (!Object.hasOwn(MODES, mode) || !Object.hasOwn(FORMATS, format)) {
    return null;
  }
  const { label, ...taglines } = MODES[mode as Mode];
  const { label: formatLabel, answer } = FORMATS[format as Format];
  const { lines, leaderboard, coins } = scoringOf(mode as Mode, ruleset);
  // A prompt and a hidden meme suggest nothing: a list of names would give answers away.
  const opening =
    ruleset === "twentyq"
      ? []
      : [
          `${answer} before the time runs out`,
          ...(format === "knowledge" && !isCrowd(ruleset)
            ? ["Possible answers appear in a dropdown as you type"]
            : [])
        ];
  return {
    title: `${label} ${formatLabel} Mode: ${taglines[format as Format]}`,
    rules: [...opening, ...lines, ...modeRules(ruleset, mode as Mode, teams)],
    leaderboard: teams
      ? leaderboard.replace("the top half", "the winning team")
      : leaderboard,
    history: HISTORY[mode as Mode],
    coins
  };
}
