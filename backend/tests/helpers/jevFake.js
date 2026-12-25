import { afterEach, beforeEach, vi } from "vitest";
import { ask, setJevClient } from "../../utils/jev.js";

export const QUESTIONS = Object.freeze({
  same: Object.freeze({
    type: "noul",
    instructions: "Does `typed` name the same meme as `canonical`?"
  })
});
export const SCOPE = Object.freeze({
  key: "judge:ann",
  limit: 30,
  windowMs: 600_000,
  maxChars: 40,
  user: "ann"
});
export const YES = { answers: { same: { type: "noul", noul: 0.95 } } };

// A stand-in for the SDK client: `reply(call number, request, options)` answers each call.
export function fakeClient(reply = async () => structuredClone(YES)) {
  const calls = [];
  const client = {
    calls,
    async systemOne(request, options) {
      calls.push({ request: structuredClone(request), options });
      return reply(calls.length, request, options);
    }
  };
  setJevClient(client);
  return client;
}

export const askAbout = (typed, scope = {}) =>
  ask({
    state: { typed, canonical: "Bad Luck Brian" },
    questions: QUESTIONS,
    scope: { ...SCOPE, ...scope }
  });

/** Switches the judge on for every test of the file that imports this, and off after. */
export function useJev() {
  beforeEach(() => {
    vi.stubEnv("JEV_ENABLED", "true");
    vi.stubEnv("TYPESAFE_API_KEY", "placeholder-not-a-key");
    vi.stubEnv("JEV_DAILY_CALLS", "1000");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    setJevClient(undefined);
  });
}
