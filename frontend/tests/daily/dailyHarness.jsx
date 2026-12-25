import React from "react";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import { SocketContext } from "../../src/context/useSocket";
import userReducer, { setGuest, setUser } from "../../src/redux/userSlice";
import errorReducer from "../../src/redux/errorSlice";
import DailyRoutes from "../../src/components/daily/DailyRoutes";

export const API = "http://api.test";

export const playing = {
  date: "2027-04-21",
  number: 111,
  status: "playing",
  guesses: [{ text: "Gigachat", near: true }],
  stage: 2,
  daily: {
    streak: 4,
    best: 9,
    played: 12,
    won: 10,
    dist: [1, 2, 3, 2, 1, 1]
  }
};

export const won = {
  ...playing,
  status: "won",
  guesses: [
    { text: "Gigachat", near: true },
    { text: "Gigachad", near: false }
  ],
  // The server sends the whole picture once the puzzle is over, not one stage per guess.
  stage: 6,
  answer: "Gigachad",
  share: "Rizz Daily #111 2/6\n🟥🟩",
  daily: {
    streak: 5,
    best: 9,
    played: 13,
    won: 11,
    dist: [1, 3, 3, 2, 1, 1]
  }
};

/** A reply of a failed call, with the status the server gave it. */
export const refusal = (status, message) => ({ status, body: { message } });

/**
 * Stands in for the API: each "METHOD /path" has its replies, taken in order, the last one kept.
 * `calls` lists what was asked.
 */
export function stubServer(routes) {
  const calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, { method = "GET", body } = {}) => {
      const path = url.slice(API.length);
      const key = `${method} ${path.split("?")[0]}`;
      calls.push({ key, path, body: body && JSON.parse(body) });
      const queue = routes[key] ?? [refusal(500, `no stub for ${key}`)];
      // A reply may be a promise: the test answers it when it chooses.
      const next = await (queue.length > 1 ? queue.shift() : queue[0]);
      const { status, body: data } = next.status?.toFixed
        ? next
        : { status: 200, body: next };
      return new Response(JSON.stringify(data), { status });
    })
  );
  return calls;
}

/**
 * The daily pages at an address, for an account or a guest; `serverNow` is the server's clock, and
 * null a server that never tells it.
 */
export function open(
  path = "/daily",
  { guest = false, serverNow = "2027-04-21T12:00:00.000Z" } = {}
) {
  const store = configureStore({
    reducer: { user: userReducer, error: errorReducer }
  });
  store.dispatch(
    guest
      ? setGuest("Guest 1")
      : setUser({ username: "player", verified: true, role: "user" })
  );
  const socket = {
    timeout: () => ({
      emitWithAck: () =>
        serverNow ? Promise.resolve({ serverNow }) : new Promise(() => {})
    })
  };
  return render(
    <Provider store={store}>
      <SocketContext.Provider value={socket}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/daily/*" element={<DailyRoutes />} />
          </Routes>
        </MemoryRouter>
      </SocketContext.Provider>
    </Provider>
  );
}

export const picture = () => screen.findByRole("img", { name: /meme/i });
