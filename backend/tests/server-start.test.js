import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectMongo } from "../server.js";

// Nothing listens on port 1, so the driver gives up after the timeout. NODE_ENV is appended to the
// string, which makes it the appName.
const UNREACHABLE =
  "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=200&appName=";

const startServer = (env) =>
  new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [fileURLToPath(new URL("../index.js", import.meta.url))],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        env: { ...process.env, ...env },
        // A server that stays up is killed, so it reports no exit code.
        timeout: 30_000
      }
    );
    let output = "";
    const read = (chunk) => (output += chunk);
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("close", (code) => resolve({ code, output }));
  });

describe("a database that cannot be reached at startup", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("is an error for the caller, who decides how the process ends", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {});
    // This process already holds a connection, so mongoose refuses the other string at once. The
    // server start below is the one that meets the unreachable host.
    vi.stubEnv("CONNECTION_STRING", UNREACHABLE);
    const exitCode = process.exitCode;

    await expect(connectMongo()).rejects.toThrow("MongoDB connection error");
    expect(exit).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(exitCode);
  });

  it("ends the server process as a failure", { timeout: 40_000 }, async () => {
    const { code, output } = await startServer({
      CONNECTION_STRING: UNREACHABLE,
      NODE_ENV: "development",
      PORT: "0",
      // A developer's .env must not add keys to the run (dotenv never overrides a set value).
      JWT_SECRETS: "",
      JWT_SECRET: "a-secret-of-at-least-thirty-two-bytes"
    });

    expect(output).toContain("MongoDB connection error");
    expect(code).toBe(1);
  });
});

describe("a server that cannot listen", () => {
  it("ends the process as a failure", { timeout: 40_000 }, async () => {
    // This process's in-memory database, so the child gets as far as listening.
    const { host, port } = mongoose.connection;

    const { code, output } = await startServer({
      CONNECTION_STRING: `mongodb://${host}:${port}/?directConnection=true&appName=`,
      PORT: "70000",
      NODE_ENV: "development",
      // A developer's .env must not add keys to the run (dotenv never overrides a set value).
      JWT_SECRETS: "",
      JWT_SECRET: "a-secret-of-at-least-thirty-two-bytes"
    });

    expect(output).toContain("ERR_SOCKET_BAD_PORT");
    expect(code).toBe(1);
  });
});
