import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the process does once it is up, in the order it does it. Every part is replaced by a recorder.
const steps = [];
const record = (step) => () => {
  steps.push(step);
};

vi.mock("dotenv", () => ({ default: { config: vi.fn() } }));
vi.mock("http", () => ({
  default: {
    createServer: () => ({
      listen: (_port, ready) => {
        steps.push("listen");
        ready?.();
      }
    })
  }
}));
vi.mock("../server.js", () => ({
  default: {},
  connectMongo: vi.fn(async () => steps.push("connect"))
}));
vi.mock("../socket.js", () => ({ initSocket: vi.fn(), getSocketIO: vi.fn() }));
vi.mock("../utils/tasks.js", () => ({ default: vi.fn(record("schedulers")) }));
vi.mock("../utils/questionbank.js", () => ({ default: vi.fn() }));
vi.mock("../game/transition.js", () => ({
  migrateLegacyLobbies: vi.fn(async () => steps.push("migrate"))
}));
vi.mock("../game/answerNames.js", () => ({
  backfillAnswerNames: vi.fn(async () => steps.push("backfill"))
}));
vi.mock("../game/clock.js", () => ({
  startClock: vi.fn(record("clock")),
  stopClock: vi.fn()
}));

// The index module runs on import, so each case starts from a fresh copy of it and of its parts.
beforeEach(() => {
  vi.resetModules();
  steps.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const start = async () => {
  await import("../index.js");
  await vi.waitFor(() => expect(steps).toContain("clock"));
};

describe("starting the server", () => {
  it("sets the round clock going, once, after the stored lobbies and answer names are brought up to date", async () => {
    await start();

    expect(steps.filter((step) => step === "clock")).toHaveLength(1);
    expect(steps).toEqual(
      expect.arrayContaining(["migrate", "backfill", "clock"])
    );
    expect(steps.indexOf("clock")).toBeGreaterThan(steps.indexOf("migrate"));
    expect(steps.indexOf("clock")).toBeGreaterThan(steps.indexOf("backfill"));
  });

  it.each([
    [
      "the legacy lobby migration",
      async () => (await import("../game/transition.js")).migrateLegacyLobbies,
      "Migrating legacy lobbies failed"
    ],
    [
      "the answer name backfill",
      async () => (await import("../game/answerNames.js")).backfillAnswerNames,
      "Backfilling answer names failed"
    ]
  ])(
    "reports a failure of %s and still starts the round clock",
    async (_, stepOf, message) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const error = new Error("database unavailable");
      (await stepOf()).mockRejectedValueOnce(error);

      await start();

      expect(log).toHaveBeenCalledExactlyOnceWith(message, error);
    }
  );
});
