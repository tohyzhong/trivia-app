import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import User from "../models/User.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const classicQuestion = (category, extra = {}) => ({
  question: `${category} question?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category,
  difficulty: 1,
  ...extra
});

const post = (path, cookie, body) =>
  request.post(path).set("Cookie", cookie).send(body);

beforeEach(async () => {
  await ClassicQuestion.create(classicQuestion("General", { approved: true }));
});

describe("reserved usernames", () => {
  it.each(["toLocaleString", "isPrototypeOf", "SYSTEM"])(
    "rejects %s at signup",
    async (username) => {
      const res = await request.post("/api/auth/register").send({
        email: "new@example.test",
        username,
        password: "Testpass1"
      });
      expect(res.status).toBe(400);
      expect(await User.countDocuments({ username })).toBe(0);
    }
  );
});

describe("email grammar", () => {
  it.each(["o%brien@example.com", "a&b@example.com", "first.last@example.com"])(
    "accepts %s at signup",
    async (email) => {
      const res = await request.post("/api/auth/register").send({
        email,
        username: "newplayer",
        password: "Testpass1"
      });
      expect(res.status).toBe(201);
    }
  );

  it.each(["o%brien@example.com", "a&b@example.com"])(
    "accepts %s as a new email",
    async (newEmail) => {
      const res = await post(
        "/api/settings/change-email",
        fixtures.basic.cookie,
        { username: fixtures.basic.username, newEmail }
      );
      expect(res.status).toBe(200);
    }
  );
});

describe("email domain", () => {
  it.each(["a@b", "user@localhost", "user@.com", "user@example."])(
    "refuses %s at signup",
    async (email) => {
      const res = await request.post("/api/auth/register").send({
        email,
        username: "newplayer",
        password: "Testpass1"
      });
      expect(res.status).toBe(400);
      expect(await User.countDocuments({ username: "newplayer" })).toBe(0);
    }
  );

  it.each(["a@b", "user@localhost"])(
    "refuses %s as a new email",
    async (newEmail) => {
      const res = await post(
        "/api/settings/change-email",
        fixtures.basic.cookie,
        { username: fixtures.basic.username, newEmail }
      );
      expect(res.status).toBe(400);
      expect(mail.sent).toHaveLength(0);
    }
  );
});
