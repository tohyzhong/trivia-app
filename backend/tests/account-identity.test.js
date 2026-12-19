import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { findCaseDuplicates, main } from "../scripts/check-case-duplicates.js";
import { buildIdentityIndexes } from "../server.js";
import { requestLogLine } from "../utils/http.js";
import { costFrom } from "../config.js";
import { BCRYPT_COST } from "../utils/passwordHash.js";
import { passwordTail, replaceEmail } from "../utils/links.js";
import { replacePassword } from "../utils/password.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const register = (body) =>
  request.post("/api/auth/register").send({
    email: "first@example.test",
    username: "firstuser",
    password: "Testpassword123",
    ...body
  });

describe("registration identities", () => {
  it("refuses a username that differs from a taken one only in letter case", async () => {
    await createUser({ username: "qaadmin1" });

    const res = await register({ username: "QAAdmin1" });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].msg).toBe("Username is already in use.");
    expect(await User.countDocuments({ username: /^qaadmin1$/i })).toBe(1);
    expect(await Profile.countDocuments({ username: /^qaadmin1$/i })).toBe(1);
  });

  it("refuses an email that differs from a taken one only in letter case or padding", async () => {
    await createUser({ username: "someoneelse", email: "owner@example.test" });

    const res = await register({ email: "  Owner@Example.TEST " });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].msg).toBe("Email is already in use.");
    expect(await User.countDocuments({ username: "firstuser" })).toBe(0);
  });

  it("stores the email trimmed and in lower case", async () => {
    const res = await register({ email: " New.Player@Example.TEST " });

    expect(res.status).toBe(201);
    expect((await User.findOne({ username: "firstuser" })).email).toBe(
      "new.player@example.test"
    );
  });

  it("leaves no user behind when the profile cannot be created", async () => {
    // A profile for the name already exists, so the profile insert is the step that fails.
    await Profile.create({ username: "firstuser" });

    const res = await register({});

    expect(res.status).toBe(400);
    expect(await User.countDocuments({ username: "firstuser" })).toBe(0);
    expect((await register({ username: "otheruser" })).status).toBe(201);
  });
});

describe("identity indexes", () => {
  const plan = async (model, filter) =>
    JSON.stringify(
      (await model.find(filter).explain("queryPlanner")).queryPlanner
        .winningPlan
    );
  const names = async (model) =>
    (await model.collection.indexes()).map((index) => index.name);

  it.each([
    ["users by username", () => plan(User, { username: "someone" })],
    ["users by email", () => plan(User, { email: "someone@example.test" })],
    ["profiles by username", () => plan(Profile, { username: "someone" })]
  ])(
    "looks up %s through an index, not a collection scan",
    async (_, explain) => {
      const winning = await explain();

      expect(winning).toContain("IXSCAN");
      expect(winning).not.toContain("COLLSCAN");
    }
  );

  it("builds the case-insensitive indexes beside the plain ones", async () => {
    expect(await names(User)).toEqual(
      expect.arrayContaining([
        "username_1",
        "email_1",
        "username_ci",
        "email_ci"
      ])
    );
    expect(await names(Profile)).toEqual(
      expect.arrayContaining(["username_1", "username_ci"])
    );
  });

  it("builds them on a database that already holds the plain indexes", async () => {
    // What production holds before this deploy: only the plain unique indexes.
    await User.collection.dropIndexes();
    await Profile.collection.dropIndexes();
    await User.collection.createIndex({ username: 1 }, { unique: true });
    await User.collection.createIndex({ email: 1 }, { unique: true });
    await Profile.collection.createIndex({ username: 1 }, { unique: true });

    await User.createIndexes();
    await Profile.createIndexes();

    expect(await names(User)).toEqual(
      expect.arrayContaining([
        "username_1",
        "email_1",
        "username_ci",
        "email_ci"
      ])
    );
    expect(await names(Profile)).toEqual(
      expect.arrayContaining(["username_1", "username_ci"])
    );
  });

  it("logs a failed index build without throwing", async () => {
    const failure = Object.assign(new Error("dup key: someone@example.test"), {
      codeName: "DuplicateKey"
    });
    const init = vi.spyOn(User, "init").mockRejectedValueOnce(failure);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(buildIdentityIndexes()).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledWith("Index build failed: DuplicateKey");
    init.mockRestore();
    logged.mockRestore();
  });
});

describe("password hash cost", () => {
  const login = (username, password) =>
    request.post("/api/auth/login").send({ username, password });

  it("rehashes a hash made at a lower cost on a successful login, once", async () => {
    const { username, password, user } = await createUser();
    expect(bcrypt.getRounds(user.password)).toBeLessThan(BCRYPT_COST);

    expect((await login(username, password)).status).toBe(200);
    const upgraded = (await User.findOne({ username })).password;
    expect(bcrypt.getRounds(upgraded)).toBe(BCRYPT_COST);
    expect(await bcrypt.compare(password, upgraded)).toBe(true);

    expect((await login(username, password)).status).toBe(200);
    expect((await User.findOne({ username })).password).toBe(upgraded);
  });

  it("keeps the old hash after a wrong password", async () => {
    const { username, user } = await createUser();

    expect((await login(username, "Wrongpass1")).status).toBe(401);
    expect((await User.findOne({ username })).password).toBe(user.password);
  });

  it("hashes a new registration at the configured cost", async () => {
    await register({});

    const stored = await User.findOne({ username: "firstuser" });
    expect(bcrypt.getRounds(stored.password)).toBe(BCRYPT_COST);
  });

  it.each([
    [undefined, 12],
    ["", 12],
    ["13", 13],
    ["4", 4],
    ["15", 15],
    ["3", 12],
    ["16", 12],
    ["12.5", 12],
    ["fast", 12]
  ])("takes the cost from BCRYPT_COST %j as %i", (value, cost) => {
    expect(costFrom(value)).toBe(cost);
  });
});

describe("accounts stored with a mixed-case email", () => {
  // Every account registered before emails were lower-cased on write looks like this.
  const mixedCase = async () => {
    const account = await createUser({ email: "owner@example.test" });
    await User.collection.updateOne(
      { _id: account.user._id },
      { $set: { email: "Owner@Example.Test" } }
    );
    return User.findById(account.user._id);
  };

  it("can still set a new password through a reset link", async () => {
    const user = await mixedCase();
    const claims = {
      sub: String(user._id),
      ph: passwordTail(user),
      email: user.email
    };

    expect(await replacePassword(claims, "Newpass12345")).toBeNull();

    const stored = await User.findById(user._id);
    expect(await bcrypt.compare("Newpass12345", stored.password)).toBe(true);
  });

  it("can still move to a new address through a change-email link", async () => {
    const user = await mixedCase();
    const claims = {
      sub: String(user._id),
      ph: passwordTail(user),
      email: user.email,
      newEmail: "moved@example.test"
    };

    expect(await replaceEmail(claims)).toEqual({ username: user.username });

    expect((await User.findById(user._id)).email).toBe("moved@example.test");
  });
});

describe("check-case-duplicates", () => {
  it("lists names and emails that exist twice in different letter case", async () => {
    // A scratch collection has no unique index, so a duplicate can be stored.
    const scratch = mongoose.connection.collection("scratch_accounts");
    await scratch.insertMany([
      { username: "qaadmin1", email: "a@example.test" },
      { username: "QAAdmin1", email: "b@example.test" },
      { username: "other", email: "Shared@Example.test" },
      { username: "another", email: "shared@example.test" }
    ]);

    const found = await findCaseDuplicates(scratch);

    expect(found.map((group) => [group.field, group.values])).toEqual([
      ["username", ["QAAdmin1", "qaadmin1"]],
      ["email", ["Shared@Example.test", "shared@example.test"]]
    ]);
  });

  it("finds a non-ASCII pair the index would refuse, and leaves a different accent alone", async () => {
    const scratch = mongoose.connection.collection("scratch_accents");
    await scratch.insertMany([
      { username: "Émile", email: "a@example.test" },
      { username: "émile", email: "b@example.test" },
      { username: "Emile", email: "c@example.test" }
    ]);

    const found = await findCaseDuplicates(scratch);

    expect(found.map((group) => [group.field, group.values])).toEqual([
      ["username", ["Émile", "émile"]]
    ]);
  });

  it("writes nothing to the database it reads: no index, no collection", async () => {
    const db = mongoose.connection.useDb("readonly_check");
    await db
      .collection("users")
      .insertOne({ username: "one", email: "a@b.test" });

    const script = fileURLToPath(
      new URL("../scripts/check-case-duplicates.js", import.meta.url)
    );
    await promisify(execFile)(process.execPath, [script], {
      env: {
        ...process.env,
        CONNECTION_STRING: `mongodb://${mongoose.connection.host}:${mongoose.connection.port}/`,
        NODE_ENV: "readonly_check?directConnection=true"
      }
    });

    expect((await db.collection("users").indexes()).map((i) => i.name)).toEqual(
      ["_id_"]
    );
    const collections = await db.listCollections();
    expect(collections.map((c) => c.name)).toEqual(["users"]);
    await db.dropDatabase();
  });

  it("finds nothing in a collection without duplicates", async () => {
    const scratch = mongoose.connection.collection("scratch_clean");
    await scratch.insertMany([
      { username: "one", email: "one@example.test" },
      { username: "two", email: "two@example.test" }
    ]);

    expect(await findCaseDuplicates(scratch)).toEqual([]);
  });

  describe("run as a command", () => {
    const exitCode = process.exitCode;

    afterEach(() => {
      process.exitCode = exitCode;
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    });

    // main() reads scratch collections in place of users and profiles, and keeps the suite's connection.
    const runOn = async (accounts) => {
      const scratch = {};
      for (const [name, docs] of Object.entries(accounts)) {
        scratch[name] = mongoose.connection.collection(`scratch_main_${name}`);
        await scratch[name].deleteMany({});
        await scratch[name].insertMany(docs);
      }
      vi.spyOn(mongoose.connection, "collection").mockImplementation(
        (name) => scratch[name]
      );
      vi.spyOn(dotenv, "config").mockReturnValue({});
      // main() refuses to run without it; connect is faked, so the address is never opened.
      vi.stubEnv("CONNECTION_STRING", "mongodb://unused.invalid/");
      vi.spyOn(mongoose, "connect").mockResolvedValue();
      const disconnect = vi.spyOn(mongoose, "disconnect").mockResolvedValue();
      const log = vi.spyOn(console, "log").mockImplementation(() => {});

      await main();

      expect(disconnect).toHaveBeenCalledTimes(1);
      return log.mock.calls.flat();
    };

    it("names each duplicate and fails, so the index is not built over it", async () => {
      const lines = await runOn({
        users: [{ username: "qaadmin1" }, { username: "QAAdmin1" }],
        profiles: [{ username: "dana" }, { username: "Dana" }]
      });

      expect(lines).toEqual([
        'users.username: "QAAdmin1", "qaadmin1"',
        'profiles.username: "Dana", "dana"',
        "2 case-duplicate group(s) found"
      ]);
      expect(process.exitCode).toBe(1);
    });

    it("reports none and succeeds on clean collections", async () => {
      const lines = await runOn({
        users: [{ username: "one" }],
        profiles: [{ username: "two" }]
      });

      expect(lines).toEqual(["0 case-duplicate group(s) found"]);
      expect(process.exitCode).toBe(0);
    });
  });
});

describe("request log line", () => {
  const tokens = { "response-time": () => "3.2" };
  const line = (originalUrl) =>
    requestLogLine(
      tokens,
      { id: "req-1", method: "GET", originalUrl },
      { statusCode: 200 }
    );

  it("carries the request id and the path, never the query string", () => {
    expect(line("/api/auth/verify?token=secret.jwt.value&x=1")).toBe(
      "req-1 GET /api/auth/verify 200 3.2 ms"
    );
    expect(line("/api/profile")).toBe("req-1 GET /api/profile 200 3.2 ms");
  });
});

describe("error responses", () => {
  it("answers a bad stripe signature without the library's message", async () => {
    const res = await request
      .post("/api/shop/webhook")
      .set("stripe-signature", "t=1,v1=bad")
      .set("Content-Type", "application/json")
      .send("{}");

    expect(res.status).toBe(400);
    expect(res.text).toBe("Invalid webhook signature.");
  });

  it("answers a garbage session cookie with no error details", async () => {
    const res = await request
      .get("/api/auth/me")
      .set("Cookie", "token=garbage.not.ajwt");

    expect(res.status).toBe(401);
    expect(JSON.stringify(res.body)).not.toMatch(
      /JsonWebTokenError|jwt|stack/i
    );
  });
});
