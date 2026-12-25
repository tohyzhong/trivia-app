import { createSlice, PayloadAction } from "@reduxjs/toolkit";

interface UserState {
  email: string;
  username: string;
  verified: boolean;
  chatBan: boolean;
  gameBan: boolean;
  isAuthenticated?: boolean;
  role: string;
}

const initialState: UserState = {
  email: "",
  username: "",
  verified: undefined,
  chatBan: undefined,
  gameBan: undefined,
  isAuthenticated: undefined,
  role: undefined
};

const userSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    setUser: (
      state,
      action: PayloadAction<{
        username: string;
        email: string;
        verified: boolean;
        chatBan: boolean;
        gameBan: boolean;
        role: string;
      }>
    ) => {
      state.username = action.payload.username;
      state.email = action.payload.email;
      state.verified = action.payload.verified;
      state.chatBan = action.payload.chatBan;
      state.gameBan = action.payload.gameBan;
      state.isAuthenticated = true;
      state.role = action.payload.role ?? "user";
    },
    // A guest has a name to play under and no account, so they do not count as signed in.
    setGuest: (state, action: PayloadAction<string>) => {
      state.username = action.payload;
      state.email = undefined;
      state.verified = true;
      state.chatBan = false;
      state.gameBan = false;
      state.isAuthenticated = undefined;
      state.role = "guest";
    },
    // For a reply that may arrive after logout: it must not make an empty account look signed in.
    setChatBan: (state, action: PayloadAction<boolean>) => {
      if (state.username) state.chatBan = action.payload;
    },
    logout: (state) => {
      state.username = undefined;
      state.email = undefined;
      state.verified = undefined;
      state.chatBan = undefined;
      state.gameBan = undefined;
      state.isAuthenticated = undefined;
      state.role = undefined;
    }
  }
});

export const { setUser, setGuest, setChatBan, logout } = userSlice.actions;

export default userSlice.reducer;
