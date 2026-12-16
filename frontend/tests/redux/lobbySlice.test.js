import { describe, expect, it } from "vitest";
import reducer, {
  clearLobby,
  setHintRevealed,
  setLobby
} from "../../src/redux/lobbySlice.tsx";

describe("clearLobby", () => {
  it("forgets the lobby, its status and any revealed hint, and keeps the player's coins and power-ups", () => {
    let state = reducer(
      undefined,
      setLobby({
        lobbyId: "abc",
        categories: ["Science"],
        currency: 70,
        powerups: { hintBoosts: 2, addTimes: 1, doublePoints: 0 },
        status: "in-progress"
      })
    );
    state = reducer(state, setHintRevealed([1, 3]));

    state = reducer(state, clearLobby());

    expect(state).toMatchObject({
      lobbyId: null,
      categories: null,
      status: "",
      hintRevealed: [],
      currency: 70,
      powerups: { hintBoosts: 2, addTimes: 1, doublePoints: 0 }
    });
  });
});
