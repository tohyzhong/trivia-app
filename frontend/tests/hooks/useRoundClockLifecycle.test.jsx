import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sampleServerOffset,
  useRoundClock
} from "../../src/hooks/useRoundClock.tsx";

const T0 = Date.parse("2026-01-01T00:00:00.000Z");
const NEVER = T0 + 10 ** 10;
const SKEW = 3_600_000;

// The server reads `server.skew` ahead of the seed and stamps each reply halfway through `server.delay`.
const server = { skew: SKEW, delay: 0 };
let began;
const answerAfterDelay = () =>
  new Promise((resolve) => {
    const serverNow = new Date(
      T0 + server.skew + performance.now() - began + server.delay / 2
    );
    setTimeout(() => resolve({ serverNow }), server.delay);
  });
const ackSocket = (reply = answerAfterDelay) => {
  const emitWithAck = vi.fn(reply);
  return { timeout: vi.fn(() => ({ emitWithAck })), emitWithAck };
};
const settle = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const showTab = (state) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  return act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(50);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  began = performance.now();
  server.skew = SKEW;
  server.delay = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("sampleServerOffset requests", () => {
  it("asks the server for its time", async () => {
    const socket = ackSocket(async () => ({ serverNow: new Date(T0) }));

    await sampleServerOffset(socket);

    expect(socket.emitWithAck).toHaveBeenCalledWith("time");
  });
});

describe("useRoundClock before the server answers", () => {
  it("counts on from the seed whatever the page clock reads when it starts", async () => {
    vi.advanceTimersByTime(5000);
    const { result } = renderHook(() =>
      useRoundClock(null, new Date(T0), null)
    );

    await settle(1000);

    expect(result.current).toBe(T0 + 1000);
  });

  it.each([
    ["is reached while it starts", 0],
    ["has passed before it starts", -1000]
  ])("asks for no animation frame when the cutoff %s", async (_, before) => {
    const frames = vi.spyOn(globalThis, "requestAnimationFrame");
    renderHook(() => useRoundClock(null, new Date(T0), T0 + before));

    await settle(500);

    expect(frames).not.toHaveBeenCalled();
  });

  it("asks for no frame after the one that reaches the cutoff", async () => {
    const frames = vi.spyOn(globalThis, "requestAnimationFrame");
    // The fake animation frame fires on the next 16 ms boundary of the page clock.
    const toNextFrame = 16 - (performance.now() % 16);
    renderHook(() => useRoundClock(null, new Date(T0), T0 + toNextFrame));

    await settle(500);

    expect(frames).toHaveBeenCalledTimes(1);
  });
});

describe("useRoundClock timers", () => {
  it.each([
    ["a countdown", NEVER],
    ["no countdown", null]
  ])(
    "keeps counting, then leaves no timer or frame after unmount with %s",
    async (_, cutoff) => {
      const { result, unmount } = renderHook(() =>
        useRoundClock(null, new Date(T0), cutoff)
      );
      await settle(1000);
      expect(result.current).toBeGreaterThan(T0 + 900);
      expect(result.current).toBeLessThanOrEqual(T0 + 1000);

      unmount();

      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it("moves to animation frames when a countdown starts, and keeps counting", async () => {
    const frames = vi.spyOn(globalThis, "requestAnimationFrame");
    const { result, rerender } = renderHook(
      ({ cutoff }) => useRoundClock(null, new Date(T0), cutoff),
      { initialProps: { cutoff: null } }
    );
    expect(frames).not.toHaveBeenCalled();

    rerender({ cutoff: NEVER });
    await settle(1000);

    expect(frames).toHaveBeenCalled();
    expect(result.current).toBeGreaterThan(T0 + 900);
    expect(result.current).toBeLessThanOrEqual(T0 + 1000);
  });
});

describe("useRoundClock sampling", () => {
  it("shows the sampled server time as soon as the first sample is in", async () => {
    const socket = ackSocket();
    const { result } = renderHook(() =>
      useRoundClock(socket, new Date(T0), null)
    );

    await settle(50);

    // No frame is due yet and the slow tick is 250 ms away: only the sample can have moved it.
    expect(result.current).toBeGreaterThanOrEqual(T0 + SKEW);
    expect(result.current).toBeLessThan(T0 + SKEW + 50);
  });

  it.each([[50], [100]])(
    "takes a later sample whose round trip is %s ms, after a first one of 0 ms",
    async (delay) => {
      const socket = ackSocket();
      const { result } = renderHook(() =>
        useRoundClock(socket, new Date(T0), NEVER)
      );
      await settle(1000);

      // A minute on the link is slower, and the server's reading disagrees with the first by an hour.
      server.delay = delay;
      server.skew = 2 * SKEW;
      await settle(60_000 + 5 * delay);

      const elapsed = 61_000 + 5 * delay;
      const lag = T0 + 2 * SKEW + elapsed - result.current;
      expect(lag).toBeGreaterThanOrEqual(0);
      expect(lag).toBeLessThan(17);
    }
  );

  it("shows the true time at once when the tab is shown again", async () => {
    const socket = ackSocket(() => new Promise(() => {}));
    const { result } = renderHook(() =>
      useRoundClock(socket, new Date(T0), null)
    );
    await settle(100);
    expect(result.current).toBe(T0);

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(result.current).toBe(T0 + 100);
  });

  it("does not sample while the tab is hidden, and does when it is shown", async () => {
    const socket = ackSocket();
    renderHook(() => useRoundClock(socket, new Date(T0), NEVER));
    await settle(50);
    const atMount = socket.emitWithAck.mock.calls.length;
    expect(atMount).toBeGreaterThan(0);

    await showTab("hidden");
    expect(socket.emitWithAck).toHaveBeenCalledTimes(atMount);
    await showTab("visible");

    expect(socket.emitWithAck).toHaveBeenCalledTimes(2 * atMount);
  });

  it("stops listening for the tab being shown after unmount", async () => {
    const socket = ackSocket();
    const { unmount } = renderHook(() =>
      useRoundClock(socket, new Date(T0), NEVER)
    );
    await settle(50);
    const atMount = socket.emitWithAck.mock.calls.length;
    expect(atMount).toBeGreaterThan(0);
    unmount();

    await showTab("visible");

    expect(socket.emitWithAck).toHaveBeenCalledTimes(atMount);
  });

  it("samples the socket it was last given and stops sampling the old one", async () => {
    const first = ackSocket();
    const second = ackSocket();
    const { rerender } = renderHook(
      ({ socket }) => useRoundClock(socket, new Date(T0), NEVER),
      { initialProps: { socket: first } }
    );
    await settle(50);
    const atMount = first.emitWithAck.mock.calls.length;
    expect(atMount).toBeGreaterThan(0);

    rerender({ socket: second });
    await settle(60_100);

    expect(second.emitWithAck).toHaveBeenCalledTimes(2 * atMount);
    expect(first.emitWithAck).toHaveBeenCalledTimes(atMount);
  });

  it("ignores a late answer of the socket it was given before", async () => {
    // The first socket answers after 80 ms with a clock an hour off the second socket's. The delay
    // stays under the 100 ms round trip the hook still accepts, so only the socket change can drop it.
    const late = ackSocket(
      () =>
        new Promise((resolve) => {
          const serverNow = new Date(
            T0 + 2 * SKEW + performance.now() - began + 40
          );
          setTimeout(() => resolve({ serverNow }), 80);
        })
    );
    const second = ackSocket();
    const { result, rerender } = renderHook(
      ({ socket }) => useRoundClock(socket, new Date(T0), NEVER),
      { initialProps: { socket: late } }
    );
    await settle(10);
    rerender({ socket: second });

    await settle(1000);

    const lag = T0 + SKEW + 1010 - result.current;
    expect(lag).toBeGreaterThanOrEqual(0);
    expect(lag).toBeLessThan(17);
  });
});
