import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { SEEDED_PICTURE, storedPicture } from "./helpers/pictures.js";
import { mail } from "./helpers/fakes.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures } from "./helpers/users.js";

beforeEach(() => storedPicture());

const ADMIN = "therizzquiz@gmail.com";
const MARKUP =
  '<script>alert(1)</script><a href="https://evil.example/x">go</a>';

// The injected markup must reach the sent HTML as inert text.
const expectInert = (html) => {
  expect(html).not.toContain("<script>");
  expect(html).not.toContain('<a href="https://evil.example/x">');
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
};

const contact = (cookie, body = {}) => {
  const req = request.post("/api/settings/contact");
  if (cookie) req.set("Cookie", cookie);
  return req.send({
    name: "Pat",
    email: "pat@example.com",
    subject: "Hi",
    message: "Hello",
    ...body
  });
};

describe("contact form mail", () => {
  it("escapes markup in the name, subject and message of both mails", async () => {
    const owner = await createUser({ email: "owner@example.com" });

    const res = await contact(owner.cookie, {
      name: MARKUP,
      subject: MARKUP,
      message: MARKUP
    });

    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(2);
    for (const { html } of mail.sent) expectInert(html);
  });

  it("mails the admin address and the signed-in user's own address, never the body's", async () => {
    const owner = await createUser({ email: "owner@example.com" });

    await contact(owner.cookie, { email: "victim@example.com" });

    expect(mail.sent.map((message) => message.to).sort()).toEqual(
      [ADMIN, "owner@example.com"].sort()
    );
  });

  it("mails only the admin address for a visitor who is not signed in", async () => {
    const res = await contact(null, { email: "victim@example.com" });

    expect(res.status).toBe(200);
    expect(mail.sent.map((message) => message.to)).toEqual([ADMIN]);
  });

  it("rejects a recipient list in the body and sends nothing", async () => {
    const res = await contact(null, { to: ["a@example.com", "b@example.com"] });

    expect(res.status).toBe(400);
    expect(mail.sent).toHaveLength(0);
  });

  it("answers 500 when the admin mail cannot be delivered", async () => {
    mail.rejectNext();

    const res = await contact(null);

    expect(res.status).toBe(500);
  });
});

describe("a mail failure after a database write", () => {
  it("keeps the new account and answers 201 with mailSent false at registration", async () => {
    mail.rejectNext();

    const res = await request.post("/api/auth/register").send({
      email: "fresh@example.com",
      username: "freshuser",
      password: "Testpassword123"
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ message: "User registered", mailSent: false });
    expect(await User.countDocuments({ username: "freshuser" })).toBe(1);
  });

  it("reports mailSent true when the mail goes out", async () => {
    const res = await request.post("/api/auth/register").send({
      email: "fresh@example.com",
      username: "freshuser",
      password: "Testpassword123"
    });

    expect(res.body.mailSent).toBe(true);
  });

  it("answers 200 and keeps the report when the report mail fails", async () => {
    const target = await createUser();
    mail.rejectNext();

    const res = await request
      .post("/api/profile/report")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        reported: target.username,
        source: "profile",
        reasons: ["Spam"]
      });

    expect(res.status).toBe(200);
    expect(res.body.mailSent).toBe(false);
    const profile = await Profile.findOne({ username: target.username });
    expect(profile.reports[fixtures.basic.username]).toEqual(["Spam"]);
  });

  it.each(["ban", "chatban"])(
    "answers 200 and keeps the %s when its mail fails",
    async (route) => {
      const target = await createUser();
      mail.rejectNext();

      const res = await staffRequest(
        "post",
        `/api/profile/${route}`,
        fixtures.admin.cookie,
        { bannedUser: target.username, reason: "Spam", unban: false }
      );

      expect(res.status).toBe(200);
      expect(res.body.mailSent).toBe(false);
      const field = route === "ban" ? "gameBan" : "chatBan";
      expect((await User.findById(target.id))[field]).toBe(true);
    }
  );
});

describe("a mail failure after a question write", () => {
  it("deletes the question and answers 200 when the rejection mail fails", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await ClassicQuestion.create({
      question: "Q?",
      options: ["a", "b", "c", "d"],
      correctOption: 1,
      explanation: "e",
      category: "Community",
      difficulty: 1,
      approved: false,
      createdBy: "author"
    });
    mail.rejectNext();

    const res = await request
      .delete(`/api/questions/reject-classic/${stored._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: "no" });

    expect(res.status).toBe(200);
    expect(res.body.mailSent).toBe(false);
    expect(await ClassicQuestion.findById(stored._id)).toBeNull();
  });

  it("approves the question and answers 200 when the approval mail fails", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await KnowledgeQuestion.create({
      question: SEEDED_PICTURE,
      correctOption: "Sigma",
      difficulty: 1,
      approved: false,
      createdBy: "author"
    });
    mail.rejectNext();

    const res = await request
      .put(`/api/questions/approve-knowledge/${stored._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 2 });

    expect(res.status).toBe(200);
    expect(res.body.mailSent).toBe(false);
    expect((await KnowledgeQuestion.findById(stored._id)).approved).toBe(true);
  });
});

describe("moderation mail content", () => {
  it("escapes a submitted question and the reason in the rejection mail", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await ClassicQuestion.create({
      question: MARKUP,
      options: ["a", "b", "c", "d"],
      correctOption: 1,
      explanation: "e",
      category: "Community",
      difficulty: 1,
      approved: false,
      createdBy: "author"
    });

    await request
      .delete(`/api/questions/reject-classic/${stored._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: MARKUP });

    const [rejection] = mail.to("author@example.com");
    expectInert(rejection.html);
    expect(rejection.html.match(/&lt;script&gt;/g)).toHaveLength(2);
  });

  it("escapes the question and explanation in the edit mail", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await ClassicQuestion.create({
      question: "Q?",
      options: ["a", "b", "c", "d"],
      correctOption: 1,
      explanation: MARKUP,
      category: "Community",
      difficulty: 1,
      approved: false,
      createdBy: "author"
    });

    await request
      .put(`/api/questions/update-classic/${stored._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({
        question: MARKUP,
        correctOption: 1,
        options: ["a", "b", "c", "d"],
        explanation: MARKUP,
        difficulty: 1,
        category: "Community"
      });

    expectInert(mail.to("author@example.com")[0].html);
  });
});

describe("account moderation mail content", () => {
  it("escapes the reason in the ban notice and the ban record", async () => {
    const target = await createUser();

    await staffRequest("post", "/api/profile/ban", fixtures.admin.cookie, {
      bannedUser: target.username,
      reason: MARKUP,
      unban: false
    });

    expect(mail.sent).toHaveLength(2);
    for (const { html } of mail.sent) expectInert(html);
  });

  it("escapes the chat history in the report mail", async () => {
    const target = await createUser();
    await Lobby.create({
      lobbyId: "chat-lobby",
      host: target.username,
      gameType: "versus-classic",
      // The chat is read only from a lobby the reporter plays in.
      players: { [fixtures.basic.username]: { ready: true } },
      chatMessages: [
        { sender: target.username, message: MARKUP, timestamp: new Date() }
      ]
    });

    await request
      .post("/api/profile/report")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        reported: target.username,
        source: "lobby",
        lobbyId: "chat-lobby",
        reasons: ["Spam"]
      });

    // The chat is in the admins' mail only; the reporter's confirmation carries none.
    expect(mail.sent).toHaveLength(2);
    expectInert(mail.to(ADMIN)[0].html);
    expect(mail.to(fixtures.basic.email)[0].html).not.toContain("<script>");
  });
});

describe("question submissions", () => {
  const classic = (extra) => ({
    question: "Is this mine?",
    options: ["a", "b", "c", "d"],
    correctOption: 1,
    explanation: "yes",
    category: "Community",
    difficulty: 1,
    approved: false,
    ...extra
  });

  it("credits a classic submission to the signed-in user, not the body's createdBy", async () => {
    const res = await request
      .post("/api/questions/request")
      .set("Cookie", fixtures.basic.cookie)
      .send(classic({ createdBy: "someone_else" }));

    expect(res.status).toBe(201);
    const stored = await ClassicQuestion.findOne({
      question: /Is this mine/
    });
    expect(stored.createdBy).toBe(fixtures.basic.username);
    expect(stored.question).toBe(
      `[Contributed by ${fixtures.basic.username}] Is this mine?`
    );
  });

  it("accepts a classic submission without a createdBy", async () => {
    const res = await request
      .post("/api/questions/request")
      .set("Cookie", fixtures.basic.cookie)
      .send(classic());

    expect(res.status).toBe(201);
  });

  it("credits a knowledge submission to the signed-in user, not the body's createdBy", async () => {
    const res = await request
      .post("/api/questions/requestknowledge")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        question: SEEDED_PICTURE,
        answer: "Sigma",
        difficulty: 2,
        rights: RIGHTS,
        createdBy: "someone_else"
      });

    expect(res.status).toBe(201);
    const stored = await KnowledgeQuestion.findOne({
      question: SEEDED_PICTURE
    });
    expect(stored.createdBy).toBe(fixtures.basic.username);
  });
});
