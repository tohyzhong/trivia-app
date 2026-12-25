import { ReadableStream } from "node:stream/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchTrends, TRENDS_URL } from "../utils/trendFetch.js";
import {
  jsonReply,
  MEMES,
  oneId,
  padded,
  refused,
  replying
} from "./helpers/trendReplies.js";

afterEach(() => vi.restoreAllMocks());

describe("fetchTrends", () => {
  it("asks the constant address once, refusing redirects, handing fetch a 10 s abort signal", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetchImpl = replying(MEMES);

    await fetchTrends(fetchImpl);

    expect(TRENDS_URL).toBe("https://api.imgflip.com/get_memes");
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetchImpl.mock.calls).toEqual([
      [
        TRENDS_URL,
        {
          redirect: "error",
          headers: { Accept: "application/json" },
          signal: timeout.mock.results[0].value
        }
      ]
    ]);
  });

  it("ranks by array position and keeps only id and name", async () => {
    const extra = { url: "x", width: 1, height: 1, box_count: 2, captions: 9 };
    const extras = MEMES.map((meme) => ({ ...meme, ...extra }));

    const { items, dropped } = await fetchTrends(replying(extras));

    expect(dropped).toBe(0);
    expect(items[0]).toStrictEqual({
      imgflipId: "100001",
      name: "Distracted Boyfriend",
      rank: 1
    });
    expect(items[99]).toMatchObject({ imgflipId: "100100", rank: 100 });
  });
});

describe("fetchTrends refuses", () => {
  it.each(refused)("%s", async (_case, reply) => {
    const run = fetchTrends(async () => reply());

    await expect(run).rejects.toThrow(/^trend reply refused: [a-z ]+$/);
  });

  it("a body passing the limit with its second piece, ending the stream there", async () => {
    const pieces = [padded(300_000), " ".repeat(300_000)].map((text) =>
      Buffer.from(text)
    );
    const cancel = vi.fn();
    // Never closes: only a reader that stops at the limit finishes.
    const body = new ReadableStream({
      pull(stream) {
        const piece = pieces.shift();
        if (piece) stream.enqueue(piece);
      },
      cancel
    });
    const headers = { "content-type": "application/json" };

    const run = fetchTrends(async () => new Response(body, { headers }));

    await expect(run).rejects.toThrow("trend reply refused: body too large");
    expect(cancel).toHaveBeenCalled();
  });

  it("but not a body of exactly 524,288 bytes or 200 entries", async () => {
    const big = await fetchTrends(async () => jsonReply(padded(524_288)));
    const others = MEMES.map(({ id, name }) => ({ id: `${id}b`, name }));
    const long = await fetchTrends(replying([...MEMES, ...others]));

    expect(big.items).toHaveLength(100);
    expect(long.items).toHaveLength(200);
  });
});

describe("fetchTrends on each item", () => {
  const withItem = (bad) => [MEMES[0], bad, ...MEMES.slice(2)];

  it.each([
    ["a 101-character name", { id: "7", name: "a".repeat(101) }],
    ["a blank name", { id: "7", name: "   " }],
    ["a name holding NUL", { id: "7", name: "a\0b" }],
    ["a line break in a name", { id: "7", name: "a\nb" }],
    ["a right-to-left override", { id: "7", name: "a\u202Eb" }],
    ["a zero-width space", { id: "7", name: "a\u200Bb" }],
    ["a blocked name", { id: "7", name: "kike" }],
    ["a 33-character id", { id: "7".repeat(33), name: "Fine" }],
    ["a numeric id", { id: 7, name: "Fine" }],
    ["no object at all", null]
  ])("drops %s and keeps the other ranks", async (_case, bad) => {
    const { items, dropped } = await fetchTrends(replying(withItem(bad)));

    expect(dropped).toBe(1);
    expect(items.map((item) => item.rank)).toEqual(
      MEMES.map((_, i) => i + 1).filter((rank) => rank !== 2)
    );
  });

  it("stores a name trimmed and NFKC-folded, 100 characters allowed", async () => {
    const edge = [
      { id: "1".repeat(32), name: `  ${"a".repeat(100)}  ` },
      { id: "2", name: "\uFF24oge" }
    ];

    const { items } = await fetchTrends(replying([...edge, ...MEMES.slice(2)]));

    expect(items.slice(0, 2).map((item) => item.name)).toEqual([
      "a".repeat(100),
      "Doge"
    ]);
  });

  it("counts 20 entries of one id as one good item", async () => {
    await expect(fetchTrends(replying(oneId))).rejects.toThrow(
      "trend reply refused: too few items"
    );
  });

  it("keeps the first entry of an id, and both ids of one name", async () => {
    const [first, second, third, ...others] = MEMES;
    const repeat = { id: first.id, name: second.name };
    const namesake = { id: third.id, name: first.name };

    const { items, dropped } = await fetchTrends(
      replying([first, repeat, namesake, ...others])
    );

    expect(dropped).toBe(1);
    expect(items).toHaveLength(99);
    expect(items.slice(0, 2)).toEqual([
      { imgflipId: first.id, name: first.name, rank: 1 },
      { imgflipId: third.id, name: first.name, rank: 3 }
    ]);
  });

  it("does not let a bad entry take its id", async () => {
    const bad = { id: MEMES[1].id, name: "" };

    const { items } = await fetchTrends(replying([bad, ...MEMES.slice(1)]));

    expect(items[0]).toMatchObject({ imgflipId: MEMES[1].id, rank: 2 });
  });

  it("refuses 19 good items and accepts 20", async () => {
    const bad = { id: "7", name: "" };
    const nineteen = fetchTrends(replying([...MEMES.slice(0, 19), bad]));

    await expect(nineteen).rejects.toThrow(
      "trend reply refused: too few items"
    );
    const twenty = await fetchTrends(replying(MEMES.slice(0, 20)));
    expect(twenty.items).toHaveLength(20);
  });
});
