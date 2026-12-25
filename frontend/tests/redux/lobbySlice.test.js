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

describe("whether Meme 20 Questions is offered", () => {
  const checked = setLobby({
    lobbyId: null,
    powerups: {},
    twentyqAvailable: true
  });
  const created = setLobby({ lobbyId: "abc", powerups: {} });

  it("is forgotten on leaving, and kept by a lobby created after the next check", () => {
    let state = reducer(reducer(undefined, checked), clearLobby());
    expect(state.twentyqAvailable).toBe(false);

    state = reducer(reducer(state, checked), created);

    expect(state.twentyqAvailable).toBe(true);
  });
});
