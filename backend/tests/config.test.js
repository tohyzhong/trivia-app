import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { enforceConfig } from "../config.js";

const COMPLETE = {
  NODE_ENV: "production",
  PORT: "8080",
  CONNECTION_STRING: "mongodb://127.0.0.1:27017/",
  FRONTEND_URL: "http://localhost:5173",
  JWT_SECRET: "a-secret-of-at-least-thirty-two-bytes",
  STRIPE_SECRET_KEY: "sk_test_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_dummy",
  EMAIL_USER: "boot@example.test",
  EMAIL_PASS: "dummy"
};

function boot(overrides) {
  const env = { ...COMPLETE, ...overrides };
  for (const [name, value] of Object.entries(env))
    if (value === undefined) delete env[name];
  const exit = vi.fn();
  const log = { warn: vi.fn(), error: vi.fn() };
  enforceConfig(env, { exit, log });
  return { exit, log };
}

describe("a complete configuration", () => {
  it.each(["production", "development", "test", "e2e"])(
    "boots in %s without a message",
    (NODE_ENV) => {
      const { exit, log } = boot({ NODE_ENV });

      expect(exit).not.toHaveBeenCalled();
      expect(log.warn).not.toHaveBeenCalled();
      expect(log.error).not.toHaveBeenCalled();
    }
  );

  it("accepts a rotation list in place of a single secret", () => {
    const { exit } = boot({
      JWT_SECRET: undefined,
      JWT_SECRETS: `${"n".repeat(32)}, ${"o".repeat(32)}`
    });

    expect(exit).not.toHaveBeenCalled();
  });

  it.each(["", "2027-03-01"])('accepts DAILY_EPOCH "%s"', (DAILY_EPOCH) => {
    expect(boot({ DAILY_EPOCH }).exit).not.toHaveBeenCalled();
  });

  it("accepts an https address for FRONTEND_URL", () => {
    const { exit, log } = boot({ FRONTEND_URL: "https://quiz.example.test" });

    expect(exit).not.toHaveBeenCalled();
    expect(log.error).not.toHaveBeenCalled();
  });

  it("accepts secrets of exactly 32 bytes where a weak one stops the server", () => {
    const secret = "x".repeat(32);
    const { exit, log } = boot({
      NODE_ENV: "development",
      JWT_SECRET: secret,
      LINK_SECRET: secret,
      MFA_KEY: secret
    });

    expect(exit).not.toHaveBeenCalled();
    expect(log.error).not.toHaveBeenCalled();
  });
});

describe("a missing required variable", () => {
  it.each(Object.keys(COMPLETE).filter((name) => name !== "NODE_ENV"))(
    "stops the server when %s is missing, even in production",
    (name) => {
      const { exit, log } = boot({ [name]: undefined });

      expect(exit).toHaveBeenCalledWith(1);
      expect(log.error.mock.calls.flat().join(" ")).toContain(name);
    }
  );

  it("treats a blank value as missing", () => {
    expect(boot({ PORT: "  " }).exit).toHaveBeenCalledWith(1);
  });

  it("stops the server when neither JWT_SECRET nor JWT_SECRETS is set", () => {
    const { exit, log } = boot({ JWT_SECRET: undefined });

    expect(exit).toHaveBeenCalledWith(1);
    expect(log.error.mock.calls.flat().join(" ")).toContain("JWT_SECRET");
  });

  it.each(["localhost:5173", "not a url", "ftp://files.example.test"])(
    "stops the server when FRONTEND_URL is %s, not an http(s) address",
    (FRONTEND_URL) => {
      const { exit, log } = boot({ FRONTEND_URL });

      expect(exit).toHaveBeenCalledWith(1);
      expect(log.error.mock.calls.flat().join(" ")).toContain("FRONTEND_URL");
    }
  );

  it.each(["2027-1-1", "2027-02-30", "soon"])(
    "stops the server when DAILY_EPOCH is %s, not a date",
    (DAILY_EPOCH) => {
      const { exit, log } = boot({ DAILY_EPOCH });

      expect(exit).toHaveBeenCalledWith(1);
      expect(log.error.mock.calls.flat().join(" ")).toContain("DAILY_EPOCH");
    }
  );

  it("never prints a value", () => {
    const secret = "short-secret-value";
    const link = "short-link-value";
    const url = "not-an-address-value";
    const printed = (overrides) => {
      const { log } = boot(overrides);
      return [...log.error.mock.calls, ...log.warn.mock.calls].flat().join(" ");
    };

    // The branch that lists weak settings, and the one that lists missing or invalid ones.
    const weak = printed({ JWT_SECRET: secret, LINK_SECRET: link });
    const invalid = printed({ FRONTEND_URL: url, JWT_SECRET: secret });

    expect(weak).toContain("JWT_SECRET");
    expect(invalid).toContain("FRONTEND_URL");
    for (const text of [weak, invalid])
      for (const value of [secret, link, url, COMPLETE.EMAIL_PASS])
        expect(text).not.toContain(value);
  });
});

describe("RATE_LIMIT_FACTOR", () => {
  it("is a warning in production, where it would scale every limit", () => {
    const { exit, log } = boot({ RATE_LIMIT_FACTOR: "100" });

    expect(exit).not.toHaveBeenCalled();
    expect(log.warn.mock.calls.flat().join(" ")).toContain("RATE_LIMIT_FACTOR");
  });

  it.each(["development", "test", "e2e"])("is fine in %s", (NODE_ENV) => {
    const { exit, log } = boot({ NODE_ENV, RATE_LIMIT_FACTOR: "100" });

    expect(exit).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });
});

describe("BCRYPT_COST", () => {
  it("is a warning in production when it lowers the password hash cost", () => {
    const { exit, log } = boot({ BCRYPT_COST: "5" });

    expect(exit).not.toHaveBeenCalled();
    expect(log.warn.mock.calls.flat().join(" ")).toContain("BCRYPT_COST");
  });

  it.each(["12", "13"])("is fine in production at %s", (BCRYPT_COST) => {
    const { log } = boot({ BCRYPT_COST });

    expect(log.warn).not.toHaveBeenCalled();
  });
});

describe.each([
  ["a JWT_SECRET under 32 bytes", { JWT_SECRET: "x".repeat(31) }, "JWT_SECRET"],
  [
    "a short key in the JWT_SECRETS list",
    { JWT_SECRET: undefined, JWT_SECRETS: `${"n".repeat(32)},short` },
    "JWT_SECRETS"
  ],
  [
    "a LINK_SECRET under 32 bytes",
    { LINK_SECRET: "x".repeat(31) },
    "LINK_SECRET"
  ],
  ["an MFA_KEY under 32 bytes", { MFA_KEY: "x".repeat(31) }, "MFA_KEY"]
])("%s", (_, overrides, variable) => {
  it("only warns in production, naming the variable", () => {
    const { exit, log } = boot(overrides);

    expect(exit).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn.mock.calls.flat().join(" ")).toContain(variable);
  });

  it.each(["development", "test"])("stops the server in %s", (NODE_ENV) => {
    const { exit, log } = boot({ ...overrides, NODE_ENV });

    expect(exit).toHaveBeenCalledWith(1);
    expect(log.error).toHaveBeenCalled();
  });

  it("stops the server in production with STRICT_CONFIG=1", () => {
    const { exit } = boot({ ...overrides, STRICT_CONFIG: "1" });

    expect(exit).toHaveBeenCalledWith(1);
  });
});

describe.each([["prod"], [undefined]])(
  "an unknown NODE_ENV (%s)",
  (NODE_ENV) => {
    it("only warns, since the server may be a deployed stage", () => {
      const { exit, log } = boot({ NODE_ENV });

      expect(exit).not.toHaveBeenCalled();
      expect(log.warn).toHaveBeenCalledTimes(1);
      expect(log.warn.mock.calls.flat().join(" ")).toContain("NODE_ENV");
    });

    it("stops the server with STRICT_CONFIG=1", () => {
      expect(boot({ NODE_ENV, STRICT_CONFIG: "1" }).exit).toHaveBeenCalledWith(
        1
      );
    });
  }
);

describe("the boot check", () => {
  afterEach(() => {
    vi.doUnmock("dotenv");
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  // The .env file is stood in for: loading it sets `file`, and no real file is read.
  it.each([
    ["starts when the .env file holds every setting", COMPLETE, []],
    ["stops when the .env file lacks one", { ...COMPLETE, PORT: "" }, [[1]]]
  ])("%s", async (_, file, exits) => {
    // Blank whatever the shell already holds, so only the stood-in file decides.
    for (const name of [
      ...Object.keys(COMPLETE),
      "JWT_SECRETS",
      "STRICT_CONFIG",
      "RATE_LIMIT_FACTOR",
      "BCRYPT_COST",
      "LINK_SECRET",
      "MFA_KEY"
    ])
      vi.stubEnv(name, "");
    vi.doMock("dotenv", () => ({
      default: {
        config: () => {
          for (const [name, value] of Object.entries(file))
            vi.stubEnv(name, value);
        }
      }
    }));
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.resetModules();

    await import("../bootCheck.js");

    expect(exit.mock.calls).toEqual(exits);
  });
});

describe("the server process", () => {
  const entry = fileURLToPath(new URL("../index.js", import.meta.url));

  // The child can reach no real database or port: nothing listens on port 1, and port 0 is any free
  // one. The empty JWT_SECRETS keeps a developer's .env list from replacing JWT_SECRET (dotenv
  // never overrides a variable that is set).
  const run = (overrides) =>
    spawnSync(process.execPath, [entry], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      env: {
        ...COMPLETE,
        CONNECTION_STRING: "mongodb://127.0.0.1:1/",
        PORT: "0",
        JWT_SECRETS: "",
        NODE_OPTIONS: process.env.NODE_OPTIONS,
        ...overrides
      },
      encoding: "utf8",
      timeout: 30_000
    });

  it("exits before it connects when STRICT_CONFIG=1 meets a short secret", () => {
    const child = run({ JWT_SECRET: "too-short", STRICT_CONFIG: "1" });

    expect(child.status).toBe(1);
    expect(child.stderr).toContain("JWT_SECRET");
    expect(child.stdout).not.toContain("Server is running");
  });

  it("names a missing variable instead of failing inside a module that reads it", () => {
    const child = run({ STRIPE_SECRET_KEY: undefined });

    expect(child.status).toBe(1);
    expect(child.stderr).toMatch(/Missing.*STRIPE_SECRET_KEY/);
    expect(child.stderr).not.toContain("apiKey");
  });
});
