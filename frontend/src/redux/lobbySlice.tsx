import { createSlice } from "@reduxjs/toolkit";

interface LobbyState {
  lobbyId: string | null;
  categories: string[] | null;
  currency: number;
  powerups: {
    hintBoosts: number;
    addTimes: number;
    doublePoints: number;
  };
  status: string;
  hintRevealed: number[] | string;
  // Unsent chat lines, by lobby and channel: they outlive the screen they were typed on.
  chatDrafts: Record<string, string>;
  /** Whether the server's judge is on, so Meme 20 Questions can be chosen. */
  twentyqAvailable: boolean;
}

const initialState: LobbyState = {
  lobbyId: null,
  categories: null,
  currency: 0,
  powerups: {
    hintBoosts: 0,
    addTimes: 0,
    doublePoints: 0
  },
  status: "",
  hintRevealed: [],
  chatDrafts: {},
  twentyqAvailable: false
};

const lobbySlice = createSlice({
  name: "lobby",
  initialState,
  reducers: {
    setLobby: (state, action) => {
      state.lobbyId = action.payload.lobbyId;
      state.categories = action.payload.categories;
      state.currency = action.payload.currency ?? 0;
      state.powerups = {
        hintBoosts: action.payload.powerups.hintBoosts ?? 0,
        addTimes: action.payload.powerups.addTimes ?? 0,
        doublePoints: action.payload.powerups.doublePoints ?? 0
      };
      state.status = action.payload.status ?? "";
      // Only the lobby check says it: a created lobby keeps what that last said.
      state.twentyqAvailable =
        action.payload.twentyqAvailable ?? state.twentyqAvailable;
    },
    setCurrency: (state, action) => {
      state.currency = action.payload;
    },
    setPowerups: (state, action) => {
      state.powerups = {
        hintBoosts: action.payload.hintBoosts ?? 0,
        addTimes: action.payload.addTimes ?? 0,
        doublePoints: action.payload.doublePoints ?? 0
      };
    },
    setStatusRedux: (state, action) => {
      state.status = action.payload;
    },
    setHintRevealed: (state, action) => {
      state.hintRevealed = action.payload;
    },
    resetHintRevealed: (state) => {
      state.hintRevealed = [];
    },
    setChatDraft: (state, action) => {
      state.chatDrafts[action.payload.channel] = action.payload.text;
    },
    clearLobby: (state) => {
      state.chatDrafts = {};
      state.lobbyId = null;
      state.categories = null;
      state.status = "";
      state.hintRevealed = [];
      // The next lobby check says whether the judge is on.
      state.twentyqAvailable = false;
    }
  }
});

export const {
  setLobby,
  setCurrency,
  setPowerups,
  setStatusRedux,
  setHintRevealed,
  resetHintRevealed,
  setChatDraft,
  clearLobby
} = lobbySlice.actions;

export default lobbySlice.reducer;
