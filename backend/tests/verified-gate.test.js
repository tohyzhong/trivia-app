import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Lobby from "../models/Lobby.js";
import { mail } from "./helpers/fakes.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

let unverified;

beforeEach(async () => {
  unverified = await createUser({ username: "unverified", verified: false });
});

const classicQuestion = {
  question: "Which?",
  options: ["a", "b", "c", "d"],
  correctOption: 1,
  explanation: "because",
  category: "Community",
  difficulty: 1,
  approved: false
};

const GATED = [
  ["post", "/api/lobby/create", { gameType: "solo-classic" }],
  ["post", "/api/knowledgelobby/create", { gameType: "solo-knowledge" }],
  ["post", "/api/questions/request", classicQuestion],
  [
    "post",
    "/api/questions/requestknowledge",
    { question: "meme.jpg", answer: "Meme", difficulty: 1, rights: RIGHTS }
  ],
  [
    "post",
    "/api/profile/report",
    { reported: "someone", source: "profile", reasons: ["Spam"] }
  ],
  [
    "post",
    "/api/question-reports",
    { questionId: "000000000000000000000001", reason: "Unclear" }
  ],
  ["post", "/api/shop/create-checkout-session", { amount: 100 }],
  ["post", "/api/shop/buy-powerup", { powerupName: "Hint Boost" }],
  ["get", "/api/shop/cosmetics", undefined],
  ["post", "/api/shop/buy-cosmetic", { id: "npc" }],
  ["post", "/api/shop/equip-cosmetic", { kind: "title", id: null }]
];

describe("routes that need a verified email address", () => {
  it.each(GATED)(
    "%s %s answers 403 to an unverified account",
    async (method, path, body) => {
      const res = await request[method](path)
        .set("Cookie", unverified.cookie)
        .send(body);

      expect(res.status).toBe(403);
      expect(res.body.message).toBe("Verify your email address first.");
    }
  );

  it("creates no lobby, question or mail for the refused requests", async () => {
    await createUser({ username: "someone" });
    for (const [method, path, body] of GATED)
      await request[method](path).set("Cookie", unverified.cookie).send(body);

    expect(await Lobby.countDocuments()).toBe(0);
    expect(await ClassicQuestion.countDocuments()).toBe(0);
    expect(mail.sent).toHaveLength(0);
  });

  it("lets the same account in once it is verified", async () => {
    const verified = await createUser({ username: "verified" });

    const res = await request
      .post("/api/questions/request")
      .set("Cookie", verified.cookie)
      .send(classicQuestion);

    expect(res.status).toBe(201);
  });

  it("still lets an unverified account read and fix its own account", async () => {
    const res = await request
      .get("/api/profile/unverified")
      .set("Cookie", unverified.cookie);

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(false);
  });
});
