import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import AnswerName from "../models/AnswerName.js";
import AuditLog from "../models/AuditLog.js";
import TrendSuggestion from "../models/TrendSuggestion.js";
import runSchedulers, { refreshTrends } from "../utils/tasks.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import {
  envelope,
  jsonReply,
  marker,
  MEMES,
  oneId,
  redirected,
  refused,
  replying
} from "./helpers/trendReplies.js";
import { fixtures } from "./helpers/users.js";

const jobs = vi.hoisted(() => []);
vi.mock("node-cron", () => ({
  default: { schedule: (...args) => jobs.push(args) }
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const DAY_1 = new Date("2026-01-01T04:15:00Z");
const DAY_2 = new Date("2026-01-02T04:15:00Z");
const run = (fetchImpl, at = DAY_1) => {
  vi.stubEnv("TREND_INTAKE", "on");
  return refreshTrends(fetchImpl, at);
};
const stored = () => TrendSuggestion.find().sort({ rank: 1 }).lean();
const rowNamed = (name) => TrendSuggestion.findOne({ name }).lean();
const quiet = () => ({
  log: vi.spyOn(console, "log").mockImplementation(() => {}),
  error: vi.spyOn(console, "error").mockImplementation(() => {})
});

describe("the trend job", () => {
  it("stores the 100 names with ranks 1 to 100 as new", async () => {
    const { log } = quiet();

    await run(replying(MEMES));

    const rows = await stored();
    expect(rows.map((row) => row.rank)).toEqual(MEMES.map((_, i) => i + 1));
    expect(rows[0]).toMatchObject({
      imgflipId: "100001",
      name: "Distracted Boyfriend",
      norm: "distracted boyfriend",
      status: "new",
      firstSeenAt: DAY_1,
      lastSeenAt: DAY_1
    });
    expect(log).toHaveBeenCalledWith(
      "Stored 100 trend suggestion(s), dropped 0."
    );
  });

  it("updates rather than duplicates, and keeps a decided status", async () => {
    quiet();
    await run(replying(MEMES));
    await TrendSuggestion.updateOne(
      { imgflipId: "100002" },
      { status: "dismissed" }
    );

    await run(replying([...MEMES].reverse()), DAY_2);

    expect(await stored()).toHaveLength(100);
    expect(await rowNamed("Drake Hotline Bling")).toMatchObject({
      status: "dismissed",
      rank: 99,
      firstSeenAt: DAY_1,
      lastSeenAt: DAY_2
    });
  });

  const failures = [
    ...refused,
    ["a redirect", null, redirected],
    ["19 good items", () => jsonReply(envelope(MEMES.slice(0, 19)))],
    ["20 entries of one id", () => jsonReply(envelope(oneId))]
  ];

  it.each(failures)(
    "leaves the list as it was after %s",
    async (_case, reply, fetchImpl) => {
      const { error } = quiet();
      await run(replying(MEMES));
      const before = await stored();

      await run(fetchImpl ?? (async () => reply()), DAY_2);

      expect(await stored()).toEqual(before);
      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls.join()).not.toContain(marker);
    }
  );

  it("leaves the old list when a write throws part way", async () => {
    const { error } = quiet();
    await run(replying(MEMES));
    const before = await stored();
    const { db } = mongoose.connection;
    const collection = TrendSuggestion.collection.collectionName;
    // The database itself refuses the 50th row, after 49 have been written.
    await db.command({
      collMod: collection,
      validator: { name: { $ne: "Poison" } }
    });

    try {
      const next = MEMES.map((m, i) =>
        i === 49 ? { id: "9", name: "Poison" } : m
      );
      await run(replying(next), DAY_2);
    } finally {
      await db.command({ collMod: collection, validator: {} });
    }

    expect(await stored()).toEqual(before);
    expect(error.mock.calls.join()).not.toContain("Poison");
  });

  it.each([undefined, "off", "ON"])(
    "asks for nothing when TREND_INTAKE is %s",
    async (value) => {
      vi.stubEnv("TREND_INTAKE", value);
      const fetchImpl = replying(MEMES);

      await refreshTrends(fetchImpl);

      expect(fetchImpl).not.toHaveBeenCalled();
      expect(await stored()).toEqual([]);
    }
  );

  it("is scheduled daily at 04:15 UTC", async () => {
    quiet();
    vi.stubEnv("TREND_INTAKE", "on");
    vi.stubGlobal("fetch", replying(MEMES));
    runSchedulers();
    expect(fetch).not.toHaveBeenCalled();

    const [, job, options] = jobs.find(([when]) => when === "15 4 * * *");
    await job(new Date());

    expect(options).toEqual({ timezone: "UTC" });
    expect(await stored()).toHaveLength(100);
  });
});

const as = (method, path, user = fixtures.admin) =>
  request[method](`/api/admin/trends${path}`).set("Cookie", user.cookie);
const list = async (query = "") => (await as("get", query)).body;
const ranks = (body) => body.trends.map((trend) => trend.rank);
const oneTo = (n) => Array.from({ length: n }, (_, i) => i + 1);

describe("the trend routes", () => {
  it("list the latest ranking, 50 a page, in rank order", async () => {
    quiet();
    await run(replying(MEMES));

    const first = await list();
    const second = await list("?page=1");

    expect(ranks(first)).toEqual(oneTo(50));
    expect(ranks(second)).toEqual(oneTo(100).slice(50));
    expect([first.hasMore, second.hasMore]).toEqual([true, false]);
    expect(first.trends[0]).toStrictEqual({
      _id: expect.any(String),
      name: "Distracted Boyfriend",
      rank: 1,
      status: "new",
      known: false,
      firstSeenAt: DAY_1.toISOString()
    });
  });

  it("answers each row's screen, and hides an unsafe one unless asked", async () => {
    quiet();
    await run(replying(MEMES));
    const at = new Date("2026-01-01T05:00:00Z");
    await TrendSuggestion.updateOne(
      { imgflipId: "100001" },
      {
        $set: {
          screen: { meme: true, safe: true, relevance: 0.8, at }
        }
      }
    );
    await TrendSuggestion.updateOne(
      { imgflipId: "100002" },
      {
        $set: {
          screen: { meme: true, safe: false, relevance: 0.5, at }
        }
      }
    );

    expect((await list()).trends[0]).toMatchObject({
      rank: 1,
      screen: { meme: true, safe: true, relevance: 0.8, at: at.toISOString() }
    });
    // The page fills up: rank 51 takes the place of the hidden rank 2.
    expect(ranks(await list())).toEqual(oneTo(51).filter((rank) => rank !== 2));
    expect((await list("?showUnsafe=true")).trends[1]).toMatchObject({
      rank: 2,
      screen: { safe: false }
    });
    // Unscreened rows carry no screen.
    expect((await list()).trends[1]).not.toHaveProperty("screen");
  });

  it("leave out names that left the ranking, which keep their status on return", async () => {
    quiet();
    await run(replying(MEMES));
    await TrendSuggestion.updateOne(
      { imgflipId: "100001" },
      { status: "used" }
    );

    await run(replying(MEMES.slice(2)), DAY_2);
    const second = [await list(), await list("?page=1")];
    await run(replying(MEMES), new Date("2026-01-03T04:15:00Z"));

    expect(second.flatMap(ranks)).toEqual(oneTo(98));
    expect((await list()).trends[0]).toMatchObject({ rank: 2 });
  });

  it("leave a known answer out unless asked, while its count is above 0", async () => {
    quiet();
    // The trending name differs from the answer in case and spacing only.
    const trending = { ...MEMES[0], name: "distracted   BOYFRIEND" };
    await run(replying([trending, ...MEMES.slice(1, 20)]));
    const answer = await AnswerName.create({
      name: "Distracted Boyfriend",
      norm: "distracted boyfriend",
      count: 1
    });

    expect(ranks(await list())).toEqual(oneTo(20).slice(1));
    expect((await list("?showKnown=true")).trends[0]).toMatchObject({
      rank: 1,
      known: true
    });
    for (const count of [0, -1]) {
      await answer.updateOne({ count });
      expect((await list()).trends[0]).toMatchObject({
        rank: 1,
        known: false
      });
    }
  });

  it.each([
    ["dismiss", "dismissed", "trend_dismiss"],
    ["used", "used", "trend_used"]
  ])(
    "%s decides one row once, with one audit row",
    async (verb, status, action) => {
      quiet();
      await run(replying(MEMES));
      const { _id } = await rowNamed("Doge");

      expect((await as("post", `/${_id}/${verb}`)).status).toBe(200);
      expect((await as("post", `/${_id}/${verb}`)).status).toBe(409);
      expect((await as("post", `/${"0".repeat(24)}/${verb}`)).status).toBe(404);

      const decided = await TrendSuggestion.find({ status: { $ne: "new" } });
      expect(decided.map((row) => [row.name, row.status])).toEqual([
        ["Doge", status]
      ]);
      expect(await AuditLog.find().lean()).toMatchObject([
        { action, actor: "admin", target: String(_id) }
      ]);
    }
  );

  const id = "0".repeat(24);
  const routes = [
    ["get", ""],
    ["post", `/${id}/dismiss`],
    ["post", `/${id}/used`]
  ];

  it.each(routes)(
    "refuse %s %s to players and visitors",
    async (method, path) => {
      expect((await as(method, path, fixtures.basic)).status).toBe(403);
      expect((await as(method, path, { cookie: "" })).status).toBe(401);
    }
  );

  it.each([
    ["get", "?page=101"],
    ["get", "?page=-1"],
    ["get", "?page=1.5"],
    ["get", "?showKnown=yes"],
    ["get", "?showUnsafe=yes"],
    ["get", "?sort=name"],
    ["post", "/nope/dismiss"],
    ["post", "/nope/used"]
  ])("answer 400 to %s %s", async (method, path) => {
    expect((await as(method, path)).status).toBe(400);
  });

  it("answer 400 to an unknown body key, and take page 100", async () => {
    const refusedBody = await as("post", `/${id}/used`).send({ name: "x" });

    expect(refusedBody.status).toBe(400);
    expect(await list("?page=100")).toEqual({
      trends: [],
      hasMore: false,
      enabled: false
    });
  });
});

describe("the intake switch in the list's reply", () => {
  it.each([
    ["on", true],
    ["", false],
    ["ON", false],
    ["true", false]
  ])("TREND_INTAKE=%j reads as %j", async (value, enabled) => {
    vi.stubEnv("TREND_INTAKE", value);

    expect((await list()).enabled).toBe(enabled);
  });
});

describe("a decided suggestion", () => {
  const doge = async () => {
    quiet();
    await run(replying(MEMES));
    return (await rowNamed("Doge"))._id;
  };

  it("refuses the other decision and keeps the first", async () => {
    const _id = await doge();

    expect((await as("post", `/${_id}/dismiss`)).status).toBe(200);
    expect((await as("post", `/${_id}/used`)).status).toBe(409);

    expect((await rowNamed("Doge")).status).toBe("dismissed");
    expect(await AuditLog.find().lean()).toMatchObject([
      { action: "trend_dismiss" }
    ]);
  });

  it("takes one of two admins deciding at once", async () => {
    const _id = await doge();
    const calls = [
      ["dismiss", "dismissed", fixtures.admin],
      ["used", "used", fixtures.superadmin]
    ];

    const replies = await concurrently(2, (i) =>
      as("post", `/${_id}/${calls[i][0]}`, calls[i][2])
    );

    const statuses = replies.map((reply) => reply.status);
    expect([...statuses].sort()).toEqual([200, 409]);
    const [verb, status, winner] = calls[statuses.indexOf(200)];
    expect((await rowNamed("Doge")).status).toBe(status);
    expect(await AuditLog.find().lean()).toMatchObject([
      { action: `trend_${verb}`, actor: winner.username }
    ]);
  });
});
