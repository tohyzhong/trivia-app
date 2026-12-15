import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sampleServerOffset,
  useRoundClock
} from "../../src/hooks/useRoundClock.tsx";

// A socket whose `time` ack is answered by `reply`; `timeout` records the wait it was given.
const ackSocket = (reply) => {
  const emitWithAck = vi.fn(reply);
  return { timeout: vi.fn(() => ({ emitWithAck })), emitWithAck };
};

describe("sampleServerOffset", () => {
  afterEach(() => vi.restoreAllMocks());

  it("takes the offset of the sample with the shortest round trip", async () => {
    // Five (sent, received) pairs of performance.now(): round trips 100, 20, 180, 10, 190 ms.
    const clock = [0, 100, 100, 120, 120, 300, 300, 310, 310, 500];
    vi.spyOn(performance, "now").mockImplementation(() => clock.shift());
    // The server's reading in each reply; only the 10 ms round trip (midpoint 305) is the answer.
    const serverNow = [1000, 2000, 3000, 10000, 5000];
    const socket = ackSocket(async () => ({
      serverNow: new Date(serverNow.shift())
    }));

    expect(await sampleServerOffset(socket)).toEqual({
      offset: 10000 - 305,
      roundTrip: 10
    });
    expect(socket.timeout).toHaveBeenCalledWith(5000);
  });

  it("keeps what it measured when an ack is lost", async () => {
    let calls = 0;
    const socket = ackSocket(async () => {
      if (++calls > 1) throw new Error("operation has timed out");
      return { serverNow: new Date(5000) };
    });

    expect(await sampleServerOffset(socket)).toMatchObject({
      offset: expect.any(Number)
    });
    expect(calls).toBe(2);
  });

  it("answers null when no sample comes back", async () => {
    const socket = ackSocket(async () => {
      throw new Error("operation has timed out");
    });

    expect(await sampleServerOffset(socket)).toBeNull();
  });

  it("ignores a server time it cannot read", async () => {
    const socket = ackSocket(async () => ({ serverNow: "not a date" }));

    expect(await sampleServerOffset(socket)).toBeNull();
    expect(socket.emitWithAck).toHaveBeenCalledTimes(5);
  });
});

describe("useRoundClock", () => {
  const T0 = Date.parse("2026-01-01T00:00:00.000Z");
  const NEVER = T0 + 10 ** 10;
  let began;
  // The server reads `skew` ahead of the seed and stamps the reply halfway through `delay`.
  const server = { skew: 3_600_000, delay: 0 };
  const stamp = () =>
    new Date(T0 + server.skew + performance.now() - began + server.delay / 2);
  const answerAfterDelay = () =>
    new Promise((resolve) => {
      const serverNow = stamp();
      setTimeout(() => resolve({ serverNow }), server.delay);
    });
  const settle = (ms) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const trueNow = (skew, elapsed) => T0 + skew + elapsed;

  beforeEach(() => {
    vi.useFakeTimers();
    began = performance.now();
    server.skew = 3_600_000;
    server.delay = 0;
  });
  afterEach(() => vi.useRealTimers());

  it("starts from the seed and moves to the sampled server time", async () => {
    const socket = ackSocket(answerAfterDelay);
    const { result } = renderHook(() =>
      useRoundClock(socket, new Date(T0), NEVER)
    );
    expect(result.current).toBe(T0);

    await settle(1000);

    // The screen redraws every 16 ms frame, so the reading is at most one frame old.
    const lag = trueNow(3_600_000, 1000) - result.current;
    expect(lag).toBeGreaterThanOrEqual(0);
    expect(lag).toBeLessThan(17);
  });

  it("samples again every minute and when the tab is shown again", async () => {
    const socket = ackSocket(answerAfterDelay);
    renderHook(() => useRoundClock(socket, new Date(T0), NEVER));
    await settle(50);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(5);

    await settle(60_000);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(10);

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(socket.emitWithAck).toHaveBeenCalledTimes(15);
  });

  it("starts no second sampling while one is still waiting for its ack", async () => {
    const socket = ackSocket(() => new Promise(() => {}));
    renderHook(() => useRoundClock(socket, new Date(T0), NEVER));
    await settle(0);

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
  });

  it("keeps running on the seed when the ack is lost or the server time is garbage", async () => {
    const lost = ackSocket(async () => {
      throw new Error("operation has timed out");
    });
    const first = renderHook(() => useRoundClock(lost, new Date(T0), NEVER));
    const garbage = ackSocket(async () => ({ serverNow: "not a date" }));
    const second = renderHook(() =>
      useRoundClock(garbage, new Date(T0), NEVER)
    );

    await settle(1000);

    for (const { result } of [first, second]) {
      expect(trueNow(0, 1000) - result.current).toBeLessThan(17);
    }
  });

  it("keeps the offset it has when a later sample is clearly worse", async () => {
    const socket = ackSocket(answerAfterDelay);
    const { result } = renderHook(() =>
      useRoundClock(socket, new Date(T0), NEVER)
    );
    await settle(1000);

    // A minute on, the network is slow and the server's reading disagrees by an hour.
    server.delay = 4000;
    server.skew = 7_200_000;
    await settle(60_000 + 20_000);

    const lag = trueNow(3_600_000, 81_000) - result.current;
    expect(lag).toBeGreaterThanOrEqual(0);
    expect(lag).toBeLessThan(17);
  });

  it("stops sampling and listening once it is unmounted", async () => {
    const socket = ackSocket(answerAfterDelay);
    const { unmount } = renderHook(() =>
      useRoundClock(socket, new Date(T0), NEVER)
    );
    await settle(0);
    unmount();

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(120_000);
    });

    expect(socket.emitWithAck).toHaveBeenCalledTimes(5);
  });

  it("stops asking for animation frames once the cutoff has passed, and keeps counting", async () => {
    const socket = ackSocket(answerAfterDelay);
    const frames = vi.spyOn(globalThis, "requestAnimationFrame");
    const cutoff = trueNow(3_600_000, 500);
    const { result } = renderHook(() =>
      useRoundClock(socket, new Date(T0), cutoff)
    );
    await settle(1000);
    const framesAtCutoff = frames.mock.calls.length;
    const readingAtCutoff = result.current;

    await settle(2000);

    expect(framesAtCutoff).toBeGreaterThan(0);
    expect(frames.mock.calls.length).toBe(framesAtCutoff);
    expect(result.current - readingAtCutoff).toBeGreaterThanOrEqual(1750);
  });

  it("takes no animation frames when there is no countdown", async () => {
    const socket = ackSocket(answerAfterDelay);
    const frames = vi.spyOn(globalThis, "requestAnimationFrame");
    const { result } = renderHook(() =>
      useRoundClock(socket, new Date(T0), null)
    );

    await settle(1000);

    expect(frames).not.toHaveBeenCalled();
    expect(trueNow(3_600_000, 1000) - result.current).toBeLessThanOrEqual(250);
  });
});
