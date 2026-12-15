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
