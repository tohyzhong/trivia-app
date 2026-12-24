// How a round is scored. These mirror the server's scoring rules (`backend/game/rules.js`), which decide the
// points; the rules text shown to players is generated from them so it cannot drift from one copy.
export const FAST_ANSWER_SECONDS = 3;
export const MAX_ANSWER_POINTS = 100;
export const MIN_ANSWER_POINTS = 40;
export const STREAK_POINTS = 10;
export const STREAK_ROUNDS = 5;
export const POINTS_PER_COIN = 100;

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

const MODE_RULES: Record<Mode, string[]> = {
  solo: [],
  coop: [
    "Every player gets one vote for their preferred answer: the team's answer is the one with the most votes",
    'If answers tie for the most votes, the round counts as "Correct" when the correct answer is one of them',
    "Teammates earn no points of their own: the team is scored once per round"
  ],
  versus: [
    "The top half of players by score win; a player with no score never wins"
  ]
};

const LEADERBOARD: Record<Mode, string> = {
  solo: "Your score, and every question you answered",
  coop: "Your share of the team score (team score ÷ players still in the game when it ends; a player who leaves earns no share), and every question you answered",
  versus:
    "Your score and every question you answered, and a win for the top half"
};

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

/** The display name of a game type such as "coop-knowledge"; a type with no name of its own shows as sent. */
export function modeDisplayName(gameType: string | null | undefined): string {
  if (!gameType) return "";
  const [mode, format] = gameType.split("-");
  if (!Object.hasOwn(MODES, mode) || !Object.hasOwn(FORMATS, format)) {
    return gameType;
  }
  return `${MODES[mode as Mode].label} ${FORMATS[format as Format].label}`;
}

/** The rules, stats and coins text of a game type such as "coop-knowledge"; null for an unknown type. */
export function gameDescription(gameType: string): GameDescription | null {
  const [mode, format] = gameType.split("-");
  if (!Object.hasOwn(MODES, mode) || !Object.hasOwn(FORMATS, format)) {
    return null;
  }
  const { label, ...taglines } = MODES[mode as Mode];
  const { label: formatLabel, answer } = FORMATS[format as Format];
  const dropdown =
    format === "knowledge"
      ? ["Possible answers appear in a dropdown as you type"]
      : [];
  return {
    title: `${label} ${formatLabel} Mode: ${taglines[format as Format]}`,
    rules: [
      `${answer} before the time runs out`,
      ...dropdown,
      ...scoring,
      ...MODE_RULES[mode as Mode]
    ],
    leaderboard: LEADERBOARD[mode as Mode],
    history: HISTORY[mode as Mode],
    coins: COINS[mode as Mode]
  };
}
