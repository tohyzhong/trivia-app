import "./helpers/testEnv.js";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { stopClock } from "../game/clock.js";
import { resetLimits } from "../utils/limits.js";
import { mailer } from "../utils/mail.js";
import { mail, socketFake } from "./helpers/fakes.js";
import { resetDb } from "./helpers/users.js";

// Mail goes through the recording transport of helpers/fakes.js; Socket.IO is replaced by its recording fake.
mailer.setTransport(mail.transport);
vi.mock("../socket.js", () => ({
  getSocketIO: () => socketFake.live ?? socketFake.io
}));

const BREACH_RANGE_URL = "https://api.pwnedpasswords.com/range/";
// A padded range answer in the service's own shape: SUFFIX:COUNT rows, padding rows with a count of 0.
const NOT_BREACHED_RANGE = [
  "0018A45C4D1DEF81644B54AB7F969B88D65:1",
  "00D4F6E8FA6EECAD2A3AA415EEC418D38EC:2",
  "011053FD0102E94D6AE2F8B83D76FAF94F6:0",
  "012A7CA357541F0AC487871FEEC1891C49C:0"
].join("\r\n");

let replSet;

beforeAll(async () => {
  // A single-node replica set, like production, so transaction-based code can be exercised.
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replSet.getUri());
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init())
  );
});

// Every test starts from the fixture users only, empty fakes and fresh rate-limit counters.
beforeEach(async () => {
  stopClock();
  // Only the breached-password lookup may call out, and it answers "not breached" unless a test stubs its own answer.
  vi.stubGlobal("fetch", async (url) => {
    if (!String(url).startsWith(BREACH_RANGE_URL))
      throw new Error(`unexpected fetch of ${url}`);
    return new Response(NOT_BREACHED_RANGE);
  });
  resetLimits();
  mail.reset();
  socketFake.reset();
  await resetDb();
});

afterAll(async () => {
  stopClock();
  await mongoose.disconnect();
  await replSet.stop();
});
