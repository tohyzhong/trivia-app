import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectMongo } from "../server.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("connecting to the database", () => {
  it("opens the database named by the connection string followed by the environment name", async () => {
    vi.stubEnv("CONNECTION_STRING", "mongodb://127.0.0.1:27018/");
    vi.stubEnv("NODE_ENV", "e2e");
    const connect = vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);

    await connectMongo();

    expect(connect).toHaveBeenCalledExactlyOnceWith(
      "mongodb://127.0.0.1:27018/e2e"
    );
  });
});
