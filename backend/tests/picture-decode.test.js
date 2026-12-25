import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import Picture from "../models/Picture.js";
import Profile from "../models/Profile.js";
import { png, upload } from "./helpers/pictures.js";
import { createUser } from "./helpers/users.js";

const toBuffer = sharp.prototype.toBuffer;
/**
 * Runs `before` ahead of every decode's result, to hold it or make it fail. A spy on the library's
 * prototype also reaches the copy the test setup has already loaded.
 */
const beforeDecode = (before) =>
  vi.spyOn(sharp.prototype, "toBuffer").mockImplementation(async function (
    ...options
  ) {
    await before.call(this);
    return toBuffer.apply(this, options);
  });

afterEach(() => vi.restoreAllMocks());

const send = (player) => upload("profile", player, png(9, 9));
const pictureOf = async (player) =>
  (await Profile.findOne({ username: player.username })).profilePicture;

describe("an upload while another picture is being decoded", () => {
  it("answers 503 and stores nothing, and uploads are taken again after", async () => {
    const [first, second] = await Promise.all([createUser(), createUser()]);
    const gate = Promise.withResolvers();
    let started = 0;
    beforeDecode(() => (++started === 1 ? gate.promise : undefined));
    // A supertest request is sent once something waits for it.
    const running = send(first).then((res) => res.status);
    await vi.waitFor(() => expect(started).toBe(1));

    const refused = await send(second);

    expect(refused.status).toBe(503);
    expect(refused.headers["retry-after"]).toBe("5");
    expect(refused.body.message).toMatch(/try again/);
    expect(await Picture.countDocuments({})).toBe(0);
    expect(await pictureOf(second)).toBe("");
    gate.resolve();
    expect(await running).toBe(201);
    expect((await send(second)).status).toBe(201);
  });

  it("answers 503 while one is held open after an earlier decode finished", async () => {
    const [first, second, third] = await Promise.all([
      createUser(),
      createUser(),
      createUser()
    ]);
    expect((await send(first)).status).toBe(201);
    const gate = Promise.withResolvers();
    let started = 0;
    beforeDecode(() => (++started === 1 ? gate.promise : undefined));
    const running = send(second).then((res) => res.status);
    await vi.waitFor(() => expect(started).toBe(1));

    const refused = await send(third);

    expect(refused.status).toBe(503);
    gate.resolve();
    expect(await running).toBe(201);
  });
});

describe("a decode that takes too long", () => {
  it("is given 5 seconds by the image library", async () => {
    const seconds = [];
    beforeDecode(function () {
      seconds.push(this.options.timeoutSeconds);
    });

    await send(await createUser());

    expect(seconds).toEqual([5]);
  });
});

describe("a decode that fails", () => {
  it.each([
    [
      "timed out",
      "timeout: 40% complete\nwebpsave: unable to encode",
      500,
      /^Server error$/
    ],
    ["ran out of memory", "VipsTracked: out of memory", 500, /^Server error$/],
    [
      "met a damaged file",
      "vipspng: libpng read error",
      415,
      /JPEG, PNG/,
      "An uploaded picture was not decoded:"
    ]
  ])(
    "because it %s is logged without the player's name and answered",
    async (_name, failure, status, message, decodeLog) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const player = await createUser();
      const failing = beforeDecode(() => {
        throw new Error(failure);
      });

      const answers = [await send(player), await send(player)];

      expect(answers.map((res) => res.status)).toEqual([status, status]);
      expect(answers[0].body.message).toMatch(message);
      const logged = log.mock.calls.flat().map(String).join("\n");
      expect(logged).toContain(failure);
      if (decodeLog) expect(logged).toContain(decodeLog);
      expect(logged).not.toContain(player.username);
      expect(await Picture.countDocuments({})).toBe(0);
      // Both decodes gave their place back.
      failing.mockRestore();
      expect((await send(player)).status).toBe(201);
    }
  );
});
