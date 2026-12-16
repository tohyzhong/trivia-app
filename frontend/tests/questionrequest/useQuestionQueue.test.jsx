import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useQuestionQueue } from "../../src/components/questionrequest/admin/useQuestionQueue.ts";

const ids = (list) => list.map((q) => q._id);
const questions = (...names) => names.map((_id) => ({ _id }));

// Each call to the fetch route answers with the next reply of the list (the last one repeats).
let fetchMock;
const serve = (...replies) => {
  let call = 0;
  fetchMock.mockImplementation(async () => {
    const reply = replies[Math.min(call++, replies.length - 1)];
    return reply.failed
      ? new Response("", { status: 500 })
      : new Response(JSON.stringify({ categories: [], ...reply }), {
          status: 200
        });
  });
};

const queueOf = async (mode) => {
  const view = renderHook(() => useQuestionQueue(mode));
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));
  return view;
};

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("useQuestionQueue loading", () => {
  it("loads nothing and shows nothing waiting while no type is chosen", async () => {
    const { result } = renderHook(() => useQuestionQueue(""));
    await act(async () => {});

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      classicQuestions: [],
      knowledgeQuestions: [],
      categories: [],
      isLoading: false,
      loadError: null,
      waitingTotal: 0
    });
  });

  it("offers the categories of the server except Community", async () => {
    serve({
      questions: questions("c1"),
      categories: ["History", "Community", "Science"]
    });

    const { result } = await queueOf("Classic");

    expect(result.current.categories).toEqual(["History", "Science"]);
    expect(ids(result.current.classicQuestions)).toEqual(["c1"]);
    expect(result.current.knowledgeQuestions).toEqual([]);
  });

  it("counts the waiting questions of the type shown, not of the other one", async () => {
    serve({ questions: questions("k1", "k2"), total: 2 });

    const { result } = await queueOf("Knowledge");

    expect(ids(result.current.knowledgeQuestions)).toEqual(["k1", "k2"]);
    expect(result.current.classicQuestions).toEqual([]);
    expect(result.current.waitingTotal).toBe(2);
  });
});

describe("useQuestionQueue clearing", () => {
  it("drops only the cleared question and counts the rest as waiting, without loading again", async () => {
    // 10 are waiting in all; the server sent the first 3.
    serve({ questions: questions("c1", "c2", "c3"), total: 10 });
    const { result } = await queueOf("Classic");
    expect(result.current.waitingTotal).toBe(10);

    act(() => result.current.removeQuestion("c2"));

    expect(ids(result.current.classicQuestions)).toEqual(["c1", "c3"]);
    expect(result.current.waitingTotal).toBe(9);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops a cleared knowledge question from the knowledge list only", async () => {
    serve({ questions: questions("k1", "k2"), total: 2 });
    const { result } = await queueOf("Knowledge");
    act(() => result.current.setClassicQuestions(questions("c1")));

    act(() => result.current.removeQuestion("k1"));

    expect(ids(result.current.knowledgeQuestions)).toEqual(["k2"]);
    expect(ids(result.current.classicQuestions)).toEqual(["c1"]);
    expect(result.current.waitingTotal).toBe(1);
  });

  it("loads the next questions each time the last loaded one is cleared and more wait", async () => {
    serve(
      { questions: questions("c1"), total: 3 },
      { questions: questions("c2"), total: 2 },
      { questions: questions("c3"), total: 1 }
    );
    const { result } = await queueOf("Classic");

    act(() => result.current.removeQuestion("c1"));
    await waitFor(() =>
      expect(ids(result.current.classicQuestions)).toEqual(["c2"])
    );
    act(() => result.current.removeQuestion("c2"));
    await waitFor(() =>
      expect(ids(result.current.classicQuestions)).toEqual(["c3"])
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not load again for a question of the other type, even if it empties that list", async () => {
    serve({ questions: questions("c1"), total: 5 });
    const { result } = await queueOf("Classic");
    act(() => result.current.setKnowledgeQuestions(questions("k1")));

    act(() => result.current.removeQuestion("k1", "Knowledge"));

    expect(result.current.knowledgeQuestions).toEqual([]);
    expect(ids(result.current.classicQuestions)).toEqual(["c1"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("useQuestionQueue retry", () => {
  it("loads again on every retry after a failure", async () => {
    serve({ failed: true }, { failed: true }, { questions: questions("c1") });
    const { result } = await queueOf("Classic");
    expect(result.current.loadError).toBe(
      "Failed to load the waiting questions."
    );

    act(() => result.current.retry());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.loadError).toBe(
      "Failed to load the waiting questions."
    );
    act(() => result.current.retry());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.loadError).toBeNull();
    expect(ids(result.current.classicQuestions)).toEqual(["c1"]);
  });
});
