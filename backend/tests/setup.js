import "./helpers/testEnv.js";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { mail, socketFake } from "./helpers/fakes.js";
import { resetDb } from "./helpers/users.js";

// The mail and Socket.IO boundaries are replaced by the recording fakes in helpers/fakes.js.
vi.mock("../utils/email.js", () => ({ default: mail.send }));
vi.mock("../socket.js", () => ({
  getSocketIO: () => socketFake.io,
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

// Every test starts from the fixture users only and empty fakes.
beforeEach(async () => {
  mail.reset();
  socketFake.reset();
  await resetDb();
});

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});
