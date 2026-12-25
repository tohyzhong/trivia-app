import { randomFillSync } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildStages } from "../utils/dailyStages.js";
import { BUSY, inDecodeSlot, savePicture } from "../utils/pictures.js";
import { png, webpInfo } from "./helpers/pictures.js";

const MAX_STAGE_BYTES = 100 * 1024;

// Noise is the hardest picture to compress, so it is the one that tests the size cap.
const noise = (width, height) =>
  sharp(randomFillSync(Buffer.alloc(width * height * 3)), {
    raw: { width, height, channels: 3 }
  })
    .webp()
    .toBuffer();

// Brighter column by column, so no two blocks of a reduction share a colour.
const gradient = (width, height) => {
  const pixels = Buffer.alloc(width * height * 3);
  for (let at = 0; at < width * height; at++)
    pixels.fill(at % width, at * 3, at * 3 + 3);
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .webp({ lossless: true })
    .toBuffer();
};

const sizeOf = (stage) => {
  const { width, height } = webpInfo(stage);
  return [width, height];
};

// The number of different colours along the first row of a picture.
async function coloursAcross(picture) {
  const { data, info } = await sharp(picture)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const colours = new Set();
  for (let x = 0; x < info.width; x++)
    colours.add(data.subarray(x * 3, x * 3 + 3).toString("hex"));
  return colours.size;
}

describe("buildStages", () => {
  // The largest stored question picture, and one as narrow as the smallest reduction is tall.
  it.each([
    [800, 1600],
    [96, 1600]
  ])(
    "makes five pictures of %i by %i, each at most 100 KB, then the picture itself",
    async (width, height) => {
      const stored = await noise(width, height);

      const stages = await buildStages(stored);

      expect(stages).toHaveLength(6);
      expect(stages[5]).toEqual(stored);
      for (const stage of stages.slice(0, 5)) {
        expect(sizeOf(stage)).toEqual([width, height]);
        expect(stage.length).toBeLessThanOrEqual(MAX_STAGE_BYTES);
      }
      expect(stages[0]).not.toEqual(stages[4]);
    }
  );

  it("shows 6, 12, 24, 48 and 96 blocks across", async () => {
    const stages = await buildStages(await gradient(192, 96));

    const blocks = await Promise.all(stages.slice(0, 5).map(coloursAcross));

    expect(blocks).toEqual([6, 12, 24, 48, 96]);
  });

  it("refuses a stage still over 100 KB after every encoding", async () => {
    const stored = await noise(96, 4000);

    await expect(buildStages(stored)).rejects.toThrow(
      `Daily puzzle stage at 96 blocks exceeds ${MAX_STAGE_BYTES} bytes after every encoding.`
    );
  });
});

// The server may have only 512 MiB, so a build shares the one decode slot of the uploads.
describe("the decode limit", () => {
  it("decodes no upload while a puzzle builds", async () => {
    const building = buildStages(await gradient(192, 96));

    const upload = await savePicture({
      bytes: png(4, 4),
      declared: "image/png",
      kind: "question",
      uploader: "someone"
    });
    await building;

    expect(upload).toBe(BUSY);
  });

  it("starts a build only once another decode is over", async () => {
    const stored = await gradient(192, 96);
    let release;
    const held = inDecodeSlot(
      () => new Promise((resolve) => (release = resolve))
    );
    let built = false;

    const building = buildStages(stored).then(() => (built = true));
    await new Promise((resolve) => setTimeout(resolve, 500));
    const whileHeld = built;
    release();
    await Promise.all([held, building]);

    expect(whileHeld).toBe(false);
    expect(built).toBe(true);
  });
});
