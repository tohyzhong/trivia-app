import { configureStore } from "@reduxjs/toolkit";
import userReducer from "./userSlice";
import lobbyReducer from "./lobbySlice";
import soundSettingsReducer from "./soundSettingsSlice";
import errorReducer from "./errorSlice";
import displaySettingsReducer, {
  asCosmeticEffects
} from "./displaySettingsSlice";
import { Middleware } from "redux";

// Stored values can be corrupt, "null", a list, partial, or unreadable (blocked storage): fall back instead of failing at start-up.
const readStored = <T extends object>(key: string, fallback: T): T => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key));
    const isObject =
      parsed && typeof parsed === "object" && !Array.isArray(parsed);
    return isObject ? { ...fallback, ...parsed } : fallback;
  } catch {
    return fallback;
  }
};

const loadUserState = () => ({
  user: readStored("user", {
    username: undefined,
    email: undefined,
    verified: false,
    chatBan: undefined,
    gameBan: undefined,
    isAuthenticated: false,
    role: undefined
  }),
  soundSettings: readStored("soundSettings", {
    overallSound: 100,
    bgmVolume: 100,
    sfxVolume: 100,
    profanityEnabled: false
  }),
  displaySettings: {
    cosmeticEffects: asCosmeticEffects(
      readStored("displaySettings", { cosmeticEffects: "full" }).cosmeticEffects
    )
  }
});

// The stylesheet reads the setting from the root element. Written only on a change: actions are
// frequent, and every write may make the browser restyle the page.
const markRoot = ({ cosmeticEffects }: { cosmeticEffects: string }) => {
  const { dataset } = document.documentElement;
  if (dataset.cosmeticEffects !== cosmeticEffects)
    dataset.cosmeticEffects = cosmeticEffects;
};

const saveUserState: Middleware = (storeAPI) => (next) => (action) => {
  const result = next(action);
  const state = storeAPI.getState();
  markRoot(state.displaySettings);

  try {
    // The email is personal data: the server sends it again on load, so it stays out of the browser's storage.
    localStorage.setItem(
      "user",
      JSON.stringify({ ...state.user, email: undefined })
    );
    localStorage.setItem("soundSettings", JSON.stringify(state.soundSettings));
    localStorage.setItem(
      "displaySettings",
      JSON.stringify(state.displaySettings)
    );
  } catch {
    // Storage is full or blocked: the session still works, it is just not remembered.
  }

  return result;
};

const store = configureStore({
  reducer: {
    user: userReducer,
    lobby: lobbyReducer,
    soundSettings: soundSettingsReducer,
    displaySettings: displaySettingsReducer,
    error: errorReducer
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(saveUserState),
  preloadedState: loadUserState()
});

markRoot(store.getState().displaySettings);

export type RootState = ReturnType<typeof store.getState>;

export default store;
