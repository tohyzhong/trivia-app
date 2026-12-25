import { describe, expect, it } from "vitest";
import { takeApplied } from "../../src/components/questionrequest/admin/questionCopies";

// The Questions tab holding one copy of the question in its queue, at stamp `__v`.
const holding = (__v) => {
  const held = { classic: [{ _id: "c1", difficulty: 4, __v }] };
  const copies = {
    queue: {
      setClassicQuestions: (change) => (held.classic = change(held.classic)),
      setKnowledgeQuestions: () => {}
    },
    search: { update: () => {} },
    panel: { setSelectedQuestion: () => {} },
    inputs: {
      setEditedDifficulties: () => {},
      setSelectedCategories: () => {}
    }
  };
  return { held, copies };
};
const applied = {
  type: "difficulty",
  question: { _id: "c1", difficulty: 4, __v: 2 },
  evidence: { suggested: 1 }
};

describe("an Apply landing on a held copy", () => {
  it.each([
    ["of the same version takes the next stamp", 2, 3],
    ["of an older version keeps its stamp, so its save is refused", 1, 1],
    ["of a later version keeps its stamp", 5, 5]
  ])("%s", (_name, before, after) => {
    const { held, copies } = holding(before);

    takeApplied(copies, applied);

    expect(held.classic[0]).toMatchObject({ difficulty: 1, __v: after });
  });
});
