import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { useJev } from "./helpers/jevFake.js";
import {
  answering,
  screenNow,
  screenOfDoc,
  waitingClassic,
  waitingKnowledge
} from "./helpers/screen.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

useJev();

const classic = (text, verdict, fields) => ({
  question: text,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category: "Community",
  approved: false,
  createdBy: "ann",
  ...(verdict && { screen: { verdict, quality: 3, at: new Date() } }),
  ...fields
});
const knowledge = (text, verdict) => ({
  question: "/api/pictures/none",
  correctOption: text,
  difficulty: 1,
  approved: false,
  createdBy: "ann",
  screen: { verdict, quality: 3, at: new Date() }
});

const queue = (query = "", type = "classic") =>
  request
    .get(`/api/questions/fetch-${type}${query}`)
    .set("Cookie", fixtures.admin.cookie);
const textsOf = (res, field = "question") =>
  res.body.questions.map((q) => q[field]);

describe("the review queue and the screen", () => {
  it.each([
    ["classic", ClassicQuestion, classic, "question"],
    ["knowledge", KnowledgeQuestion, knowledge, "correctOption"]
  ])(
    "leaves rejected %s submissions out until asked for them",
    async (type, Model, make, field) => {
      await Model.create(make("held", "hold"));
      await Model.create(make("rejected", "reject"));
      await Model.create(make("passed", "ok"));

      const res = await queue("", type);
      expect(textsOf(res, field)).toEqual(["held", "passed"]);
      expect(res.body.total).toBe(2);
      expect(res.body.questions[0].screen.verdict).toBe("hold");

      const all = await queue("?screened=1", type);
      expect(textsOf(all, field)).toEqual(["held", "rejected", "passed"]);
      expect(all.body.total).toBe(3);
    }
  );

  it("fills a page with reviewable questions past older rejected ones", async () => {
    for (let at = 0; at < 50; at++)
      await ClassicQuestion.create(classic(`spam ${at}`, "reject"));
    await ClassicQuestion.create(classic("reviewable", "ok"));
    await ClassicQuestion.create(classic("unscreened"));

    const res = await queue("?reported=1");

    expect(textsOf(res)).toEqual(["reviewable", "unscreened"]);
    expect(res.body).toMatchObject({ total: 2, pages: 1 });
  });

  it("still lists a reported question an admin approved", async () => {
    await ClassicQuestion.create(
      classic("approved", "reject", { approved: true, reportCount: 3 })
    );

    expect(textsOf(await queue("?reported=1"))).toEqual(["approved"]);
  });

  it("refuses another value of the toggle", async () => {
    const res = await queue("?screened=yes");

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Invalid screened filter.");
  });
});

describe("an admin's edit and the screen", () => {
  const BANKS = {
    classic: [
      waitingClassic,
      ["question", "options", "correctOption", "explanation", "category"]
    ],
    knowledge: [waitingKnowledge, ["question", "correctOption"]]
  };
  const marked = { screen: { verdict: "hold", quality: 3, at: new Date() } };
  // The dashboard sends the whole question back, with what the admin changed.
  const edit = (type, doc, change) => {
    const fields = [...BANKS[type][1], "difficulty"];
    const sent = doc.toObject();
    return request
      .put(`/api/questions/update-${type}/${doc.id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({
        ...Object.fromEntries(fields.map((key) => [key, sent[key]])),
        ...change
      });
  };
  const CHANGES = [
    ["classic", "question", { question: "New words?" }],
    ["classic", "options", { options: ["W", "X", "Y", "Z"] }],
    ["classic", "explanation", { explanation: "New reason." }],
    ["knowledge", "answer", { correctOption: "Keyboard Cat" }]
  ];

  it.each(CHANGES)(
    "clears the mark of a %s submission whose %s it changes",
    async (type, _what, change) => {
      const doc = await BANKS[type][0](marked);

      expect((await edit(type, doc, change)).status).toBe(200);

      expect(await screenOfDoc(doc)).toBeUndefined();
    }
  );

  it("keeps the mark when the words stay as they were", async () => {
    const doc = await waitingClassic(marked);

    expect((await edit("classic", doc, { difficulty: 2 })).status).toBe(200);

    expect((await screenOfDoc(doc)).verdict).toBe("hold");
  });

  it.each(CHANGES)(
    "gives a %s submission no mark for the %s it had before",
    async (type, _what, change) => {
      answering({ toxic: 0.96 });
      const doc = await BANKS[type][0]();
      await edit(type, doc, change);

      // The screen was sent the text as it was before the edit.
      await screenNow(doc);

      expect(await screenOfDoc(doc)).toBeUndefined();
    }
  );

  it("gives a submission retired meanwhile no mark", async () => {
    answering({ toxic: 0.96 });
    const doc = await waitingClassic();
    await ClassicQuestion.updateOne({ _id: doc._id }, { retired: true });

    await screenNow(doc);

    expect(await screenOfDoc(doc)).toBeUndefined();
  });
});
