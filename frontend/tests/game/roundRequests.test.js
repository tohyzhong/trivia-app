import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendReady,
  setLock
} from "../../src/components/game/quiz/roundRequests";
import { submitAnswer } from "../../src/components/game/quiz/submitAnswer";

const pick = { round: 2, option: 1, at: null, locked: true };

// The server's reply as the browser hands it over: a status and a body.
const reply = (status, body) =>
  new Response(body === undefined ? "" : JSON.stringify(body), { status });

const answerWith = (status, body) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => reply(status, body))
  );

beforeEach(() => answerWith(200, {}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const requests = [
  {
    name: "locking in an answer",
    returnsPick: true,
    send: (onOwnSelection) => setLock("abc123", 2, true, onOwnSelection),
    path: /\/api\/lobby\/lock\/abc123$/,
    body: { round: 2, locked: true },
    text: "Could not lock in your answer."
  },
  {
    name: "getting ready for the next round",
    send: () => sendReady("abc123", 2),
    path: /\/api\/lobby\/intermission-ready\/abc123$/,
    body: { round: 2 },
    text: "Could not mark you as ready."
  },
  {
    name: "sending an answer",
    returnsPick: true,
    send: (onOwnSelection) => submitAnswer("abc123", 2, 1, onOwnSelection),
    path: /\/api\/lobby\/submit\/abc123$/,
    body: { round: 2, option: 1 },
    text: "Could not send your answer."
  }
];

describe.each(requests)("$name", ({ send, path, body, text }) => {
  it("is a POST of the round to the lobby", async () => {
    await send(() => {});

    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toMatch(path);
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual(body);
  });

  it("tells the player why when the server refuses with a message", async () => {
    answerWith(409, { message: "The round has closed" });

    await expect(send(() => {})).rejects.toMatchObject({
      message: "The round has closed"
    });
  });

  it("tells the player so in plain words when the server refuses without a message", async () => {
    answerWith(500, {});

    await expect(send(() => {})).rejects.toMatchObject({ message: text });
  });
});

describe.each(requests.filter((request) => request.returnsPick))(
  "$name hands back the stored pick",
  ({ send }) => {
    it("gives the pick the server stored", async () => {
      answerWith(200, { ownSelection: pick });
      const onOwnSelection = vi.fn();

      await send(onOwnSelection);

      expect(onOwnSelection).toHaveBeenCalledExactlyOnceWith(pick);
    });

    it.each([
      ["a reply without a pick", 200, {}],
      ["an empty reply", 200, undefined]
    ])("gives nothing for %s", async (_, status, body) => {
      answerWith(status, body);
      const onOwnSelection = vi.fn();

      await send(onOwnSelection);

      expect(onOwnSelection).not.toHaveBeenCalled();
    });
  }
);
