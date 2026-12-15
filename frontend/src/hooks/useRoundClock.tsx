import { useEffect, useRef, useState } from "react";

export interface TimeSocket {
  timeout: (ms: number) => {
    emitWithAck: (event: "time") => Promise<{ serverNow: string | Date }>;
  };
}

interface OffsetSample {
  offset: number;
  roundTrip: number;
}

const SAMPLES = 5;
const RESYNC_MS = 60_000;
// An ack slower than this is treated as lost: it was probably held across a disconnect, so its midpoint says nothing.
const MAX_ROUND_TRIP_MS = 5_000;
// A new sample replaces the current offset unless its round trip is more than twice as long and over this.
const WORSE_ROUND_TRIP_MS = 100;
// Between frames the clock still ticks, for the countdowns that change once a second.
const SLOW_TICK_MS = 250;

/**
 * The server's clock minus `performance.now()`, from the sample with the shortest round trip
 * (its midpoint is the best guess for when the server stamped the reply). Null when no sample came back.
 */
export async function sampleServerOffset(
  socket: TimeSocket
): Promise<OffsetSample | null> {
  let best: OffsetSample | null = null;
  for (let i = 0; i < SAMPLES; i++) {
    try {
      const sent = performance.now();
      const { serverNow } = await socket
        .timeout(MAX_ROUND_TRIP_MS)
        .emitWithAck("time");
      const received = performance.now();
      const server = new Date(serverNow).getTime();
      const roundTrip = received - sent;
      if (
        Number.isFinite(server) &&
        roundTrip < (best?.roundTrip ?? Infinity)
      ) {
        best = { roundTrip, offset: server - (sent + received) / 2 };
      }
    } catch {
      break;
    }
  }
  return best;
}

/**
 * The server's current time in ms. It is redrawn every animation frame while `cutoff` (a server
 * time) is still ahead, so a countdown to it runs smoothly, and four times a second after that or
 * when there is none. The offset between the two clocks is sampled on mount, when the tab becomes
 * visible again and every minute, one sampling at a time; `seedServerNow` (any server timestamp)
 * stands in until the first sample returns. A hidden tab pauses the frames but not the clock, so
 * the first frame after it is shown already carries the true time.
 */
export function useRoundClock(
  socket: TimeSocket | null,
  seedServerNow: Date | string | null | undefined,
  cutoff: number | null
): number {
  // Fixed on the first render: the seed server time, and the matching `performance.now()`.
  const [start] = useState(() => ({
    server: seedServerNow ? new Date(seedServerNow).getTime() : Date.now(),
    local: performance.now()
  }));
  const offset = useRef(start.server - start.local);
  const roundTrip = useRef(Infinity);
  const read = () => performance.now() + offset.current;
  const [now, setNow] = useState(start.server);

  useEffect(() => {
    let frame = 0;
    let tick = 0;
    const slowly = () => {
      tick = window.setInterval(() => setNow(read()), SLOW_TICK_MS);
    };
    const step = () => {
      const current = read();
      setNow(current);
      if (cutoff !== null && current < cutoff) {
        frame = requestAnimationFrame(step);
      } else {
        slowly();
      }
    };
    if (cutoff !== null && read() < cutoff) {
      frame = requestAnimationFrame(step);
    } else {
      slowly();
    }
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(tick);
    };
  }, [cutoff]);

  useEffect(() => {
    if (!socket) return;
    let alive = true;
    let sampling = false;
    const resync = async () => {
      if (sampling) return;
      sampling = true;
      const sample = await sampleServerOffset(socket);
      sampling = false;
      const keep =
        sample !== null &&
        sample.roundTrip <=
          Math.max(2 * roundTrip.current, WORSE_ROUND_TRIP_MS);
      if (alive && sample && keep) {
        offset.current = sample.offset;
        roundTrip.current = sample.roundTrip;
        setNow(read());
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        // After a sleep the old best sample says nothing about the link now: start over.
        roundTrip.current = Infinity;
        setNow(read());
        void resync();
      }
    };
    void resync();
    const timer = setInterval(resync, RESYNC_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [socket]);

  return now;
}
