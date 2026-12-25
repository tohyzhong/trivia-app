// Builders for settlement tests: a finished lobby of one match, and one player's settlement.
export const NOW = new Date("2026-01-01T00:00:00Z");

export const lobby = ({
  gameType = "solo-classic",
  settings,
  ...state
} = {}) => ({
  lobbyId: "lobby-1",
  gameType,
  gameSettings: { numQuestions: 3, difficulty: 2, ...settings },
  gameState: {
    startedAt: new Date(1000),
    roster: ["a"],
    questionCategories: ["General", "Slang", "General"],
    playerStates: {},
    ...state
  }
});

export const settlementOf = (username, settlements) =>
  settlements.find((s) => s.username === username);

// A finished co-op match with one team score; `leavers` left while it was running.
export const coopLobby = (teamScore, stayers, leavers = []) =>
  lobby({
    gameType: "coop-classic",
    roster: [...stayers, ...leavers],
    team: { teamScore },
    playerStates: Object.fromEntries([
      ...stayers.map((name) => [name, {}]),
      ...leavers.map((name) => [name, { absent: true }])
    ])
  });

// An answer history of `correct` right, `wrong` wrong and `missing` skipped rounds, in that order.
export const marks = (correct, wrong = 0, missing = 0) =>
  Object.fromEntries(
    [
      ...Array(correct).fill("correct"),
      ...Array(wrong).fill("wrong"),
      ...Array(missing).fill("missing")
    ].map((mark, i) => [i + 1, mark])
  );
