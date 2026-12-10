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
  getSocketIO: () => socketFake.live ?? socketFake.io,
  getUserSocketMap: () => socketFake.userSocketMap
}));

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
