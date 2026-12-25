import { APIError } from "@typesafe-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import JevUsage from "../models/JevUsage.js";
import { concurrently } from "./helpers/concurrently.js";
import { askAbout, fakeClient, useJev, YES } from "./helpers/jevFake.js";

useJev();

describe("the scope limit", () => {
  it("answers rate for the 31st call of one scope in 10 minutes", async () => {
    const client = fakeClient();

    for (let n = 1; n <= 30; n += 1)
      expect((await askAbout("bad luck brain")).ok).toBe(true);
    expect(await askAbout("bad luck brain")).toEqual({
      ok: false,
      reason: "rate"
    });
    expect(client.calls).toHaveLength(30);
    expect((await askAbout("bad luck brain", { key: "judge:bob" })).ok).toBe(
      true
    );
  });
});

const today = () => new Date().toISOString().slice(0, 10);
const spent = async (user) =>
  (await JevUsage.findOne({ day: today(), user }).lean())?.calls ?? 0;
// A player's call: its own scope key, so only the daily caps can refuse it.
const askAs = (user) => askAbout("bad luck brain", { key: `k:${user}`, user });
const askAsJob = () =>
  askAbout("bad luck brain", { key: "job", user: undefined });
const BUDGET = { ok: false, reason: "budget" };
// The account's own share of the day: the one refusal a player can bring about.
const SHARE = { ok: false, reason: "share" };

describe("the daily cap", () => {
  it("answers budget once the day's calls are spent, and sends nothing", async () => {
    vi.stubEnv("JEV_DAILY_CALLS", "3");
    const client = fakeClient();

    for (let n = 1; n <= 3; n += 1) expect((await askAsJob()).ok).toBe(true);

    expect(await askAsJob()).toEqual(BUDGET);
    expect(await askAs("cat")).toEqual(BUDGET);
    expect(client.calls).toHaveLength(3);
    expect(await spent(null)).toBe(3);
  });

  it("is read from the store, so a restart does not forget it", async () => {
    vi.stubEnv("JEV_DAILY_CALLS", "3");
    await JevUsage.create({ day: today(), user: null, calls: 3 });
    const client = fakeClient();

    expect(await askAsJob()).toEqual(BUDGET);
    expect(client.calls).toHaveLength(0);
  });

  it("starts again on the next UTC day", async () => {
    vi.stubEnv("JEV_DAILY_CALLS", "3");
    await JevUsage.create({ day: "2000-01-01", user: null, calls: 3 });
    fakeClient();

    expect((await askAsJob()).ok).toBe(true);
    expect(await spent(null)).toBe(1);
  });

  it("never lets parallel first calls pass it", async () => {
    vi.stubEnv("JEV_DAILY_CALLS", "4");
    const client = fakeClient();

    const results = await concurrently(8, askAsJob);

    expect(results.filter((result) => result.ok)).toHaveLength(4);
    expect(client.calls).toHaveLength(4);
    expect(await spent(null)).toBe(4);
  });

  it("counts a call that lost the race to make the day's first row", async () => {
    fakeClient();
    // What the database does to the loser: the other caller's row appears, then the insert fails.
    vi.spyOn(JevUsage, "updateOne").mockImplementationOnce(async () => {
      await JevUsage.create({ day: today(), user: null, calls: 1 });
      throw Object.assign(new Error("duplicate key"), { code: 11000 });
    });

    expect((await askAsJob()).ok).toBe(true);
    expect(await spent(null)).toBe(2);
  });

  it.each([
    [1000, 50],
    [100, 10],
    [1010, 50]
  ])(
    "of %i gives one account %i, and no global budget after",
    async (cap, own) => {
      vi.stubEnv("JEV_DAILY_CALLS", String(cap));
      await JevUsage.create([
        { day: today(), user: null, calls: own - 1 },
        { day: today(), user: "ann", calls: own - 1 }
      ]);
      const client = fakeClient();

      expect((await askAs("ann")).ok).toBe(true);
      expect(await askAs("ann")).toEqual(SHARE);

      expect(await spent(null)).toBe(own);
      expect((await askAs("bob")).ok).toBe(true);
      expect(client.calls).toHaveLength(2);
    }
  );
});

const never = () => new Promise(() => {});
const TIMED_OUT = { ok: false, reason: "timeout" };

// Counting is stubbed out, so only timers move the call on and their clock can be faked.
function fakeClock() {
  vi.spyOn(JevUsage, "init").mockResolvedValue();
  const count = vi.spyOn(JevUsage, "updateOne").mockResolvedValue({});
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  return count;
}

// Starts `work` and returns the mock that receives its answer.
function watch(work) {
  const answered = vi.fn();
  work().then(answered);
  return answered;
}
const pass = (ms) => vi.advanceTimersByTimeAsync(ms);

describe("the deadline", () => {
  it("answers timeout after 2,000 ms of silence, and tells the SDK to stop", async () => {
    fakeClock();
    const client = fakeClient(never);

    const answered = watch(() => askAbout("bad luck brain"));
    await pass(1999);
    expect(answered).not.toHaveBeenCalled();
    await pass(1);

    expect(answered).toHaveBeenCalledWith(TIMED_OUT);
    const [{ options }] = client.calls;
    expect(options.signal.aborted).toBe(true);
    expect(options.timeout).toBe(2000);
    // The SDK would otherwise retry twice on its own, waiting up to a minute.
    expect(options.retry).toEqual({ maxRetries: 0 });
  });

  it("answers timeout when a reply stalls after its headers, and drops it", async () => {
    fakeClock();
    let dropped = false;
    // As `fetch` does it: a body that stops arriving, until aborting the request errors it.
    vi.stubGlobal("fetch", async (_, { signal }) => {
      async function* body() {
        yield Buffer.from("{");
        await new Promise((resolve, reject) => {
          signal.addEventListener("abort", () => {
            dropped = true;
            reject(signal.reason);
          });
        });
      }
      return new Response(body(), {
        headers: { "content-type": "application/json" }
      });
    });

    const answered = watch(() => askAbout("bad luck brain"));
    await pass(1999);
    expect(dropped).toBe(false);
    await pass(1);

    expect(answered).toHaveBeenCalledWith(TIMED_OUT);
    expect(dropped).toBe(true);
  });
});

describe("a slow count", () => {
  it("sends nothing once the caller has been answered", async () => {
    const count = fakeClock();
    count.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 2100, {}))
    );
    const client = fakeClient();

    const answered = watch(askAsJob);
    await pass(2000);
    expect(answered).toHaveBeenCalledWith(TIMED_OUT);
    await pass(2500);

    expect(client.calls).toHaveLength(0);
  });
});

// The error the SDK throws for a reply of `status` with these headers.
const failure = (status, headers = {}) =>
  APIError.fromResponse(status, undefined, new Headers(headers));
const failingFirst = (status, headers) => async (call) => {
  if (call === 1) throw failure(status, headers);
  return structuredClone(YES);
};
const failing = (error) => async () => {
  throw error;
};

describe("the one retry", () => {
  it.each([
    [429, { "retry-after": "1" }, 1000],
    [529, { "retry-after-ms": "200" }, 200]
  ])("after a %i with %j answers ok", async (status, headers, wait) => {
    const count = fakeClock();
    const client = fakeClient(failingFirst(status, headers));

    const answered = watch(() => askAs("ann"));
    await pass(wait - 1);
    expect(client.calls).toHaveLength(1);
    await pass(1);

    expect(answered).toHaveBeenCalledWith(
      expect.objectContaining({ ok: true })
    );
    expect(client.calls).toHaveLength(2);
    // The account's unit and the app's: the retry takes no other.
    expect(count).toHaveBeenCalledTimes(2);
  });

  it.each([
    [429, {}],
    [529, {}],
    [429, { "retry-after": "2" }],
    [429, { "retry-after-ms": "1001" }],
    [429, { "retry-after": "Wed, 21 Oct 2015 07:28:00 GMT" }]
  ])("is not made after a %i with %j", async (status, headers) => {
    const client = fakeClient(failingFirst(status, headers));

    // a busy service is a service problem, not the caller's rate limit
    expect(await askAbout("bad luck brain")).toEqual({
      ok: false,
      reason: "busy"
    });
    expect(client.calls).toHaveLength(1);
  });

  it.each([429, 529])("is not repeated after a second %i", async (status) => {
    const client = fakeClient(failing(failure(status, { "retry-after": "0" })));

    expect(await askAbout("bad luck brain")).toEqual({
      ok: false,
      reason: "busy"
    });
    expect(client.calls).toHaveLength(2);
  });

  it.each([
    ["a 500", failure(500, { "retry-after": "0" })],
    ["a 401", failure(401)],
    ["a broken connection", new Error("socket hang up")]
  ])("is not made after %s, which answers error", async (_, error) => {
    const client = fakeClient(failing(error));

    expect(await askAbout("bad luck brain")).toEqual({
      ok: false,
      reason: "error"
    });
    expect(client.calls).toHaveLength(1);
  });

  it("does not outlive the 2,000 ms of the whole call", async () => {
    fakeClock();
    const client = fakeClient(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      throw failure(429, { "retry-after": "1" });
    });

    const answered = watch(() => askAbout("bad luck brain"));
    await pass(2000);
    expect(answered).toHaveBeenCalledWith(TIMED_OUT);
    await pass(500);

    expect(client.calls).toHaveLength(1);
  });
});
