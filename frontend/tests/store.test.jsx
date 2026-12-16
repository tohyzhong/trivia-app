import { beforeEach, describe, expect, it } from "vitest";
import store from "../src/redux/store.tsx";
import { logout, setChatBan, setUser } from "../src/redux/userSlice.tsx";

const signedIn = {
  username: "player1",
  email: "player1@example.test",
  verified: true,
  chatBan: false,
  gameBan: false,
  role: "user"
};

beforeEach(() => {
  store.dispatch(logout());
});

describe("a chat ban answer from the server", () => {
  it("is stored for the signed-in player", () => {
    store.dispatch(setUser(signedIn));

    store.dispatch(setChatBan(true));

    expect(store.getState().user.chatBan).toBe(true);
  });

  it("is ignored once the player has signed out", () => {
    store.dispatch(setChatBan(false));

    expect(store.getState().user.chatBan).toBeUndefined();
  });
});

describe("persisted user state", () => {
  it("keeps the email in memory but out of localStorage", () => {
    store.dispatch(setUser(signedIn));

    expect(store.getState().user.email).toBe(signedIn.email);
    const stored = JSON.parse(localStorage.getItem("user"));
    expect(stored.username).toBe("player1");
    expect(stored.role).toBe("user");
    expect(JSON.stringify(stored)).not.toContain(signedIn.email);
  });
});
