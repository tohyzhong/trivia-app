import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BLOCKED_AFTER_ERRORS,
  useConnection,
  useResync
} from "../../src/hooks/useLobbyConnection.ts";
import { createFakeSocket } from "../game/fakeSocket";

// Counts the handlers a socket holds for each event, so a handler left behind shows.
function trackListeners(socket) {
  const live = new Map();
  const { on, off } = socket;
  socket.on = (event, handler) => {
    live.set(event, new Set(live.get(event)).add(handler));
    return on(event, handler);
  };
  socket.off = (event, handler) => {
    live.get(event)?.delete(handler);
    return off(event, handler);
  };
  return (event) => live.get(event)?.size ?? 0;
}

const failures = (socket, count) =>
  act(async () => {
    for (let i = 0; i < count; i++) socket.fire("connect_error");
  });

describe("useConnection", () => {
  it("works without a socket and says it is connecting", () => {
    const { result } = renderHook(() => useConnection(null));

    expect(result.current.connection).toBe("connecting");
    expect(() => act(() => result.current.retry())).not.toThrow();
    expect(result.current.connection).toBe("connecting");
  });

  it("starts as connected on a socket that is already up, without a loader frame", () => {
    const shown = [];
    renderHook(() => {
      const { connection } = useConnection(createFakeSocket());
      shown.push(connection);
    });

    expect(shown[0]).toBe("connected");
  });

  it("says reconnecting, not connecting, on retry once the socket has been up", async () => {
    const socket = createFakeSocket({ connected: false });
    const { result } = renderHook(() => useConnection(socket));
    expect(result.current.connection).toBe("connecting");

    await act(async () => socket.fire("connect"));
    await act(async () => socket.fire("disconnect", "transport close"));
    expect(result.current.connection).toBe("reconnecting");
    await failures(socket, BLOCKED_AFTER_ERRORS);
    expect(result.current.connection).toBe("blocked");
    act(() => result.current.retry());

    expect(result.current.connection).toBe("reconnecting");
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it("says connecting on retry when the socket never came up", async () => {
    const socket = createFakeSocket({ connected: false });
    const { result } = renderHook(() => useConnection(socket));
    await failures(socket, BLOCKED_AFTER_ERRORS);
    expect(result.current.connection).toBe("blocked");

    act(() => result.current.retry());

    expect(result.current.connection).toBe("connecting");
  });

  it("reconnects by hand only when the server closed the connection", async () => {
    const socket = createFakeSocket();
    renderHook(() => useConnection(socket));

    await act(async () => socket.fire("disconnect", "transport close"));
    expect(socket.connect).not.toHaveBeenCalled();
    await act(async () => socket.fire("disconnect", "io server disconnect"));

    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it("takes the state of a new socket that is already connected", async () => {
    const first = createFakeSocket({ connected: false });
    const second = createFakeSocket();
    const { result, rerender } = renderHook(
      ({ socket }) => useConnection(socket),
      { initialProps: { socket: first } }
    );
    await failures(first, BLOCKED_AFTER_ERRORS);
    expect(result.current.connection).toBe("blocked");

    rerender({ socket: second });

    expect(result.current.connection).toBe("connected");
  });

  it("follows and retries on the socket it was last given, and lets go of the old one", async () => {
    const first = createFakeSocket({ connected: false });
    const second = createFakeSocket({ connected: false });
    const heldFirst = trackListeners(first);
    const { result, rerender } = renderHook(
      ({ socket }) => useConnection(socket),
      { initialProps: { socket: first } }
    );

    rerender({ socket: second });
    await failures(second, BLOCKED_AFTER_ERRORS);
    expect(result.current.connection).toBe("blocked");
    act(() => result.current.retry());

    expect(second.connect).toHaveBeenCalledTimes(1);
    expect(first.connect).not.toHaveBeenCalled();
    expect(["connect", "disconnect", "connect_error"].map(heldFirst)).toEqual([
      0, 0, 0
    ]);
  });

  it("leaves no handler on the socket after unmount", () => {
    const socket = createFakeSocket();
    const held = trackListeners(socket);
    const { unmount } = renderHook(() => useConnection(socket));

    unmount();

    expect(["connect", "disconnect", "connect_error"].map(held)).toEqual([
      0, 0, 0
    ]);
  });
});

const settle = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

// Every `resync` question waits until the test answers it, in the order asked.
const slowAnswers = (socket) => {
  const waiting = [];
  socket.emitWithAck.mockImplementation(
    () => new Promise((resolve) => waiting.push(resolve))
  );
  return waiting;
};

const withFakeTimers = () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
};

describe("useResync answers", () => {
  withFakeTimers();

  it("asks nothing and reports no answer while there is no socket", async () => {
    const apply = vi.fn();
    const { result } = renderHook(() => useResync(null, apply));
    await settle(5000);

    expect(result.current).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it("asks only once the socket is connected", async () => {
    const socket = createFakeSocket({ connected: false });
    socket.answerResync({ lobbyId: "abc123" });
    const apply = vi.fn();
    const { result } = renderHook(() => useResync(socket, apply));
    await settle();
    expect(socket.emitWithAck).not.toHaveBeenCalled();
    expect(result.current).toBe(false);

    socket.connected = true;
    await act(async () => socket.fire("connect"));
    await settle();

    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({ lobbyId: "abc123" });
    expect(result.current).toBe(true);
  });

  it("is not in sync again after the connection drops", async () => {
    const socket = createFakeSocket();
    const { result } = renderHook(() => useResync(socket, vi.fn()));
    await settle();
    expect(result.current).toBe(true);

    await act(async () => socket.fire("disconnect", "transport close"));

    expect(result.current).toBe(false);
  });

  it("applies the answer of the latest apply function without asking again", async () => {
    const socket = createFakeSocket();
    const waiting = slowAnswers(socket);
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ apply }) => useResync(socket, apply), {
      initialProps: { apply: first }
    });
    await settle();
    rerender({ apply: second });
    waiting[0]({ lobbyId: "abc123" });
    await settle();

    expect(second).toHaveBeenCalledWith({ lobbyId: "abc123" });
    expect(first).not.toHaveBeenCalled();
    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
  });

  it("drops an answer that arrives after a newer question was asked", async () => {
    const socket = createFakeSocket();
    const waiting = slowAnswers(socket);
    const apply = vi.fn();
    const { result } = renderHook(() => useResync(socket, apply));
    await settle();
    await act(async () => socket.fire("disconnect", "transport close"));
    await act(async () => socket.fire("connect"));
    await settle();
    expect(waiting).toHaveLength(2);

    waiting[0]({ lobbyId: "old" });
    await settle();
    expect(apply).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
    waiting[1]({ lobbyId: "new" });
    await settle();

    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({ lobbyId: "new" });
    expect(result.current).toBe(true);
  });

  it("drops an answer that arrives after the connection went down", async () => {
    const socket = createFakeSocket();
    const waiting = slowAnswers(socket);
    const apply = vi.fn();
    const { result } = renderHook(() => useResync(socket, apply));
    await settle();
    await act(async () => socket.fire("disconnect", "transport close"));

    waiting[0]({ lobbyId: "abc123" });
    await settle();

    expect(apply).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
  });

  it("drops an answer that arrives after unmount, and asks nothing more", async () => {
    const socket = createFakeSocket();
    const waiting = slowAnswers(socket);
    const apply = vi.fn();
    const { unmount } = renderHook(() => useResync(socket, apply));
    await settle();
    unmount();

    waiting[0]({ lobbyId: "abc123" });
    await settle();
    socket.fire("connect");
    await settle();

    expect(apply).not.toHaveBeenCalled();
    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
  });
});

describe("useResync retries and sockets", () => {
  withFakeTimers();

  it("asks again after 2 s when the answer fails or is empty", async () => {
    const socket = createFakeSocket();
    socket.emitWithAck
      .mockRejectedValueOnce(new Error("timed out"))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ error: "busy" });
    const apply = vi.fn();
    renderHook(() => useResync(socket, apply));
    await settle(1999);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(2);
    await settle(1999);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(3);
    await settle(1999);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(3);
    await settle(1);

    expect(socket.emitWithAck).toHaveBeenCalledTimes(4);
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it.each([
    [3, 3000],
    [0, 1000],
    [1.5, 1500]
  ])(
    "waits the %s s the server asks for before asking again",
    async (retryAfter, waitMs) => {
      const socket = createFakeSocket();
      socket.emitWithAck.mockResolvedValueOnce({ retryAfter });
      const apply = vi.fn();
      renderHook(() => useResync(socket, apply));
      await settle(waitMs - 1);
      expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
      await settle(1);

      expect(socket.emitWithAck).toHaveBeenCalledTimes(2);
      expect(apply).toHaveBeenCalledTimes(1);
    }
  );

  // The first answer is refused, so a retry is waiting 2 s away when the test acts.
  const withRetryWaiting = async () => {
    const socket = createFakeSocket();
    socket.emitWithAck.mockResolvedValueOnce({ error: "busy" });
    const view = renderHook(() => useResync(socket, vi.fn()));
    await settle(500);
    return { socket, ...view };
  };

  it("asks at once on a new connect and drops the retry that was waiting", async () => {
    const { socket } = await withRetryWaiting();

    await act(async () => socket.fire("connect"));
    await settle(5000);

    expect(socket.emitWithAck).toHaveBeenCalledTimes(2);
  });

  it("drops the retry that was waiting when the connection drops", async () => {
    const { socket } = await withRetryWaiting();

    await act(async () => socket.fire("disconnect", "transport close"));
    await settle(5000);

    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
  });

  it("drops the retry that was waiting when the player leaves", async () => {
    const { socket, unmount } = await withRetryWaiting();

    unmount();
    await settle(5000);

    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
  });

  it("follows the socket it was last given, and lets go of the old one", async () => {
    const first = createFakeSocket();
    const second = createFakeSocket();
    const heldFirst = trackListeners(first);
    const heldSecond = trackListeners(second);
    const apply = vi.fn();
    const { rerender, unmount } = renderHook(
      ({ socket }) => useResync(socket, apply),
      { initialProps: { socket: first } }
    );
    await settle();

    rerender({ socket: second });
    await settle();

    expect(second.emitWithAck).toHaveBeenCalledTimes(1);
    expect(["connect", "disconnect"].map(heldFirst)).toEqual([0, 0]);
    unmount();
    expect(["connect", "disconnect"].map(heldSecond)).toEqual([0, 0]);
  });
});
