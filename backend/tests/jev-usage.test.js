import { describe, expect, it, vi } from "vitest";
import JevUsage from "../models/JevUsage.js";
import { buildIdentityIndexes } from "../server.js";
import { ask } from "../utils/jev.js";
import {
  askAbout,
  fakeClient,
  QUESTIONS,
  SCOPE,
  useJev
} from "./helpers/jevFake.js";

useJev();

const failedBuild = () =>
  Object.assign(new Error("dup key"), { codeName: "DuplicateKey" });

describe("the usage index", () => {
  it("is part of the start-up index step, which logs a failed build", async () => {
    vi.spyOn(JevUsage, "init").mockRejectedValueOnce(failedBuild());
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await buildIdentityIndexes();

    expect(logged).toHaveBeenCalledWith("Index build failed: DuplicateKey");
  });

  it("that cannot be built leaves every call refused, with nothing counted", async () => {
    vi.spyOn(JevUsage, "init").mockRejectedValue(failedBuild());
    const client = fakeClient();

    expect(await askAbout("bad luck brain")).toEqual({
      ok: false,
      reason: "error"
    });
    expect(client.calls).toHaveLength(0);
    expect(await JevUsage.countDocuments()).toBe(0);
  });
});

describe("a usage row", () => {
  it("is dropped by the database three days after it was made", async () => {
    fakeClient();
    const before = Date.now();

    await askAbout("bad luck brain");

    const rows = await JevUsage.find().lean();
    expect(rows).toHaveLength(2);
    for (const { at } of rows) {
      expect(at.getTime()).toBeGreaterThanOrEqual(before);
      expect(at.getTime()).toBeLessThanOrEqual(Date.now());
    }
    const indexes = await JevUsage.collection.indexes();
    expect(indexes.find((index) => index.key.at)).toMatchObject({
      expireAfterSeconds: 3 * 24 * 60 * 60
    });
  });
});

const SCORE = { type: "score", instructions: "How good?" };
const askWith = (request) =>
  ask({
    state: { typed: "x" },
    questions: QUESTIONS,
    scope: SCOPE,
    ...request
  });

describe("a call that cannot be sent", () => {
  it.each([
    ["no questions", { questions: {} }],
    ["questions left out", { questions: undefined }],
    ["questions as text", { questions: "same" }],
    ["questions as a list", { questions: [QUESTIONS.same] }],
    ["an empty question", { questions: { q: null } }],
    ["a choice question", { questions: { q: { type: "choice" } } }],
    [
      "a yes/no question that asks nothing",
      { questions: { q: { type: "noul" } } }
    ],
    ["a score without a rubric", { questions: { q: SCORE } }],
    [
      "a rubric of one level",
      { questions: { q: { ...SCORE, criteria: ["a"] } } }
    ],
    [
      "a rubric as a map",
      { questions: { q: { ...SCORE, criteria: { 0: "a" } } } }
    ],
    ["one bad question among good", { questions: { ...QUESTIONS, q: SCORE } }],
    ["a null state", { state: null }],
    ["no state", { state: undefined }],
    ["a state with no JSON form", { state: () => {} }]
  ])("with %s takes no unit", async (_, request) => {
    const client = fakeClient();

    expect(await askWith(request)).toEqual({ ok: false, reason: "error" });
    expect(client.calls).toHaveLength(0);
    expect(await JevUsage.countDocuments()).toBe(0);
  });

  const stateOf = (length) => ({ t: "a".repeat(length - '{"t":""}'.length) });

  it.each([
    [10_000, 1],
    [10_001, 0]
  ])("of a state of %i characters sends %i", async (length, sent) => {
    const client = fakeClient();

    await askWith({
      state: stateOf(length),
      scope: { ...SCOPE, maxChars: 20_000 }
    });

    expect(client.calls).toHaveLength(sent);
    expect(await JevUsage.countDocuments()).toBe(sent * 2);
  });

  it("bounds many short strings together", async () => {
    const client = fakeClient();

    expect(
      await askWith({ state: { aliases: Array(400).fill("a".repeat(30)) } })
    ).toEqual({ ok: false, reason: "error" });
    expect(client.calls).toHaveLength(0);
  });
});

const rows = () =>
  JevUsage.find({}, "-_id user calls").sort({ user: 1 }).lean();
const today = () => new Date().toISOString().slice(0, 10);

describe("the account's share", () => {
  it("is one for a name in any case", async () => {
    fakeClient();

    await askAbout("x", { user: "Ann" });
    await askAbout("x", { user: "ann" });

    expect(await rows()).toEqual([
      { user: null, calls: 2 },
      { user: "Ann", calls: 2 }
    ]);
  });

  it("stays spent when the name comes back in another case", async () => {
    await JevUsage.create({ day: today(), user: "Ann", calls: 50 });
    const client = fakeClient();

    expect(await askAbout("x", { user: "ANN" })).toEqual({
      ok: false,
      reason: "share"
    });
    expect(client.calls).toHaveLength(0);
  });

  it("is given back when the app's day is spent, as no call is made", async () => {
    await JevUsage.create({ day: today(), user: null, calls: 1000 });
    const client = fakeClient();

    expect(await askAbout("x")).toEqual({ ok: false, reason: "budget" });
    expect(client.calls).toHaveLength(0);
    expect(await rows()).toEqual([
      { user: null, calls: 1000 },
      { user: "ann", calls: 0 }
    ]);
  });
});

// The real SDK client over a stubbed `fetch`, since it is the SDK that refuses this text.
describe("text the SDK reads as a missing picture", () => {
  it("takes no unit", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    expect(
      await askAbout(`<image:${"0a".repeat(16)}>`, { maxChars: 60 })
    ).toEqual({ ok: false, reason: "error" });
    expect(fetch).not.toHaveBeenCalled();
    expect(await JevUsage.countDocuments()).toBe(0);
  });
});
