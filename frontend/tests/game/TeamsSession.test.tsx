import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSocket } from "./fakeSocket";
import {
  dropAndReconnect,
  openSession,
  resetStore,
  snapshot,
  state,
  stubLobby
} from "./lobbySessionHarness";

vi.mock("../../src/context/useSocket", async () => {
  const { createContext, useContext } = await import("react");
  const TestSocket = createContext(null);
  return { TestSocket, useSocket: () => useContext(TestSocket) };
});

let socket = createFakeSocket();
const line = (message: string) => ({ sender: "sam", message });

beforeEach(() => {
  socket = createFakeSocket();
  stubLobby({ squadChat: [line("first")] });
  resetStore();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the reader's team chat", () => {
  it("takes the lines of the lobby's details, then each new one", async () => {
    socket.answerResync(snapshot(state(5, 2), { squadChat: [line("first")] }));
    const { result } = await openSession(socket);

    await act(async () =>
      socket.fire("updateSquadChat", { chatMessage: line("second") })
    );

    expect(result.current.squadChat).toEqual([line("first"), line("second")]);
    expect(result.current.chat).toEqual([]);
  });

  it("takes the server's lines again after a dropped connection", async () => {
    socket.answerResync(snapshot(state(5, 2)));
    const { result } = await openSession(socket);

    await dropAndReconnect(
      socket,
      snapshot(state(5, 2), { squadChat: [line("first"), line("missed")] })
    );

    expect(result.current.squadChat).toEqual([line("first"), line("missed")]);
  });

  it("empties when the match is over", async () => {
    socket.answerResync(snapshot(state(5, 2), { squadChat: [line("first")] }));
    const { result } = await openSession(socket);

    await act(async () => socket.fire("updateStatus", { status: "waiting" }));

    expect(result.current.squadChat).toEqual([]);
  });
});
