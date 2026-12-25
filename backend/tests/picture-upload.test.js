import { beforeEach, describe, expect, it, vi } from "vitest";
import Picture from "../models/Picture.js";
import Profile from "../models/Profile.js";
import {
  EXIF_MARKER,
  gif,
  jpeg,
  png,
  upload,
  webp,
  webpInfo
} from "./helpers/pictures.js";
import { concurrently } from "./helpers/concurrently.js";
import { createUser } from "./helpers/users.js";

const PATH = /^\/api\/pictures\/[0-9a-f]{64}\.webp$/;
const FOUR_MB = 4 * 1024 * 1024;

let player;
beforeEach(async () => {
  player = await createUser();
});

const storedAt = (path) => Picture.findById(path.slice(14, -5));
const pictureOf = async (account) =>
  (await Profile.findOne({ username: account.username })).profilePicture;

describe.each([
  ["image/png", png],
  ["image/jpeg", jpeg],
  ["image/webp", webp],
  ["image/gif", gif]
])("an uploaded %s", (type, make) => {
  it("becomes a 256 by 256 WebP profile picture of the uploader", async () => {
    const res = await upload("profile", player, make(400, 100), type);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ picture: expect.stringMatching(PATH) });
    expect(await pictureOf(player)).toBe(res.body.picture);
    const stored = await storedAt(res.body.picture);
    expect(stored).toMatchObject({
      kind: "profile",
      uploader: player.username,
      width: 256,
      height: 256
    });
    expect(webpInfo(stored.bytes)).toMatchObject({ width: 256, height: 256 });
  });

  it("becomes a question picture at most 800 wide, its shape kept", async () => {
    const res = await upload("question", player, make(1600, 400), type);

    expect(res.status).toBe(201);
    const stored = await storedAt(res.body.picture);
    expect(webpInfo(stored.bytes)).toMatchObject({ width: 800, height: 200 });
    expect(stored).toMatchObject({ kind: "question", width: 800, height: 200 });
    expect(await pictureOf(player)).toBe("");
  });
});

describe("what re-encoding drops", () => {
  it("does not enlarge a small question picture", async () => {
    const res = await upload("question", player, png(300, 200));

    const stored = await storedAt(res.body.picture);
    expect(webpInfo(stored.bytes)).toMatchObject({ width: 300, height: 200 });
  });

  it("turns a photo upright, then removes its EXIF and location", async () => {
    const photo = jpeg(40, 24, { exif: true });
    expect(photo.includes(EXIF_MARKER)).toBe(true);

    const res = await upload("question", player, photo, "image/jpeg");

    const { bytes } = await storedAt(res.body.picture);
    const info = webpInfo(bytes);
    expect(info).toMatchObject({ width: 24, height: 40 });
    expect(info.chunks).not.toContain("EXIF");
    expect(info.chunks).not.toContain("XMP ");
    expect(bytes.includes(EXIF_MARKER)).toBe(false);
    expect(bytes.includes("Exif")).toBe(false);
  });

  it("keeps a tall question picture at most 1600 high, its shape kept", async () => {
    const res = await upload("question", player, png(500, 4000));

    const stored = await storedAt(res.body.picture);
    expect(webpInfo(stored.bytes)).toMatchObject({ width: 200, height: 1600 });
  });

  it("scales a sliver far taller than 1600 down to one pixel wide", async () => {
    const res = await upload("question", player, png(2, 20000));

    const stored = await storedAt(res.body.picture);
    expect(webpInfo(stored.bytes)).toMatchObject({ width: 1, height: 1600 });
  });

  it("reads a picture at the pixel cap", async () => {
    const res = await upload("question", player, png(4000, 4000));

    expect(res.status).toBe(201);
  });

  it("keeps only the first frame of an animation", async () => {
    const res = await upload("question", player, gif(8, 8), "image/gif");

    const { bytes } = await storedAt(res.body.picture);
    expect(webpInfo(bytes).chunks).not.toContain("ANIM");
    const { default: sharp } = await import("sharp");
    const [red, , blue] = await sharp(bytes).raw().toBuffer();
    expect(red).toBeGreaterThan(200);
    expect(blue).toBeLessThan(60);
  });

  it("stores the same picture once, however often it is uploaded", async () => {
    const other = await createUser();

    const first = await upload("question", player, png(30, 30));
    const again = await upload("question", other, png(30, 30));

    expect(again.body.picture).toBe(first.body.picture);
    expect(await Picture.countDocuments({})).toBe(1);
  });
});

describe("uploads of one picture at once", () => {
  // Ten at once are more than the server decodes together, so some are told to try again.
  it("succeed or are told to wait, and store it once", async () => {
    const responses = await concurrently(10, () =>
      upload("question", player, png(30, 30))
    );

    const statuses = responses.map((res) => res.status);
    expect(statuses).toContain(201);
    expect(statuses.filter((s) => s !== 201 && s !== 503)).toEqual([]);
    expect(await Picture.countDocuments({})).toBe(1);
  });
});

const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>'
);
// A leading comment can put a picture format's marker among the first twelve bytes.
const commented = (text) => Buffer.concat([Buffer.from(`<!--${text}-->`), SVG]);

describe("what is refused", () => {
  it.each([
    ["an SVG named a PNG", SVG, "image/png"],
    ["an SVG named an SVG", SVG, "image/svg+xml"],
    ["an SVG named a WebP", SVG, "image/webp"],
    ["an SVG that mentions GIF89a", commented("GIF89a"), "image/gif"],
    ["an SVG that mentions WEBP", commented("    WEBP"), "image/webp"],
    ["a text file", Buffer.from("just some words"), "image/png"],
    ["a JPEG sent as a PNG", jpeg(8, 8), "image/png"],
    ["a PNG cut short", png(64, 64).subarray(0, 40), "image/png"],
    ["an empty body", Buffer.alloc(0), "image/png"],
    ["a PNG claiming 100000 by 100000", png(100000, 100000, 1), "image/png"],
    ["a picture just over the pixel cap", png(4000, 4001), "image/png"]
  ])("answers 415 to %s and stores nothing", async (_name, bytes, type) => {
    const started = Date.now();

    const res = await upload("profile", player, bytes, type);
    const asQuestion = await upload("question", player, bytes, type);

    expect([res.status, asQuestion.status]).toEqual([415, 415]);
    expect(res.body.message).toMatch(/JPEG, PNG, WebP or GIF/);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await Picture.countDocuments({})).toBe(0);
    expect(await pictureOf(player)).toBe("");
  });

  it("answers 415 to JSON", async () => {
    const res = await upload(
      "profile",
      player,
      JSON.stringify({ toString: "x" }),
      "application/json"
    );

    expect(res.status).toBe(415);
    expect(res.body.message).toMatch(/JPEG, PNG, WebP or GIF/);
  });

  // A RIFF container holds more than WebP: a sound file must be refused by the sniff, before any
  // decode is spent on it.
  it("answers 415 to a RIFF file that is not a WebP, without decoding it", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const wav = Buffer.concat([
      Buffer.from("RIFF", "latin1"),
      Buffer.from([0x24, 0, 0, 0]),
      Buffer.from("WAVE", "latin1"),
      Buffer.from("fmt ", "latin1"),
      Buffer.from([0x10, 0, 0, 0]),
      Buffer.from([
        0x01, 0, 0x01, 0, 0x40, 0x1f, 0, 0, 0x40, 0x1f, 0, 0, 0x01, 0, 0x08, 0
      ]),
      Buffer.from("data", "latin1"),
      Buffer.from([0x04, 0, 0, 0]),
      Buffer.from([0, 0, 0, 0])
    ]);

    const asWebp = await upload("profile", player, wav, "image/webp");
    const asPng = await upload("profile", player, wav, "image/png");

    expect([asWebp.status, asPng.status]).toEqual([415, 415]);
    expect(errors).not.toHaveBeenCalled();
    expect(await Picture.countDocuments({})).toBe(0);
  });

  it("answers 413 above 4 MB and stores nothing, and reads 4 MB", async () => {
    const over = await upload("profile", player, Buffer.alloc(FOUR_MB + 1));
    const full = await upload("profile", player, Buffer.alloc(FOUR_MB));

    expect([over.status, full.status]).toEqual([413, 415]);
    expect(await Picture.countDocuments({})).toBe(0);
  });
});

describe("who may upload", () => {
  // A sign-up cut short can leave an account without its profile.
  it("answers 404 and keeps no picture for an account that has no profile", async () => {
    await Profile.deleteOne({ username: player.username });

    const res = await upload("profile", player, png(9, 9));

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Profile not found." });
    expect(await Profile.exists({ username: player.username })).toBeNull();
    expect(await Picture.countDocuments({})).toBe(0);
  });

  it("changes only the signed-in player's own picture", async () => {
    const other = await createUser({ profile: { profilePicture: "theirs" } });

    const res = await upload("profile", player, png(9, 9)).query({
      username: other.username
    });

    expect(res.status).toBe(201);
    expect(await pictureOf(other)).toBe("theirs");
    expect(await pictureOf(player)).toBe(res.body.picture);
  });

  // Hosting a picture needs a verified account. A game ban keeps the player's own profile but ends
  // contributions.
  it.each([
    ["no session", null, 401, 401],
    ["an unverified account", { verified: false }, 403, 403],
    ["a game-banned account", { gameBan: true }, 201, 403]
  ])(
    "answers %s on the profile and question routes",
    async (_name, fields, profile, question) => {
      const account = fields ? await createUser(fields) : { cookie: "" };

      const own = await upload("profile", account, png(9, 9));
      const contributed = await upload(
        "question",
        account,
        jpeg(8, 8),
        "image/jpeg"
      );

      expect([own.status, contributed.status]).toEqual([profile, question]);
      expect(await Picture.countDocuments({})).toBe(profile === 201 ? 1 : 0);
    }
  );

  it("answers 429 after 20 uploads in an hour, counted per account", async () => {
    const statuses = [];
    for (let i = 0; i < 21; i++) {
      // The router ignores case and a trailing slash, so the limit does too.
      const kind = i % 2 ? "PROFILE" : "question/";
      statuses.push((await upload(kind, player, Buffer.from("x"))).status);
    }
    const other = await upload("profile", await createUser(), png(9, 9));

    expect(statuses).toEqual([...Array(20).fill(415), 429]);
    expect(other.status).toBe(201);
  });
});
