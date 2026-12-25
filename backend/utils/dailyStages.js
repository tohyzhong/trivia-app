// The pictures a daily puzzle reveals one by one: the stored picture in blocks, then as it is.
import sharp from "sharp";
import { MAX_PIXELS, TIMEOUT_SECONDS, inDecodeSlot } from "./pictures.js";

// How many blocks across each stage before the last one shows.
const BLOCK_WIDTHS = [6, 12, 24, 48, 96];
const MAX_STAGE_BYTES = 100 * 1024;
// Tried in this order until a stage fits. Lossless keeps the block edges sharp and fits for all but
// very tall pictures.
const ENCODINGS = [
  { lossless: true },
  { quality: 80 },
  { quality: 50 },
  { quality: 20 }
];

const open = (bytes, options) =>
  sharp(bytes, {
    failOn: "error",
    limitInputPixels: MAX_PIXELS,
    ...options
  }).timeout({ seconds: TIMEOUT_SECONDS });

async function inBlocks(stored, size, blocks) {
  // One pipeline resizes once, so the reduction and the enlargement are two.
  const small = await open(stored)
    .resize({ width: blocks, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = small.info;
  let stage;
  for (const encoding of ENCODINGS) {
    stage = await open(small.data, { raw: { width, height, channels } })
      .resize(size.width, size.height, { fit: "fill", kernel: "nearest" })
      .webp(encoding)
      .toBuffer();
    if (stage.length <= MAX_STAGE_BYTES) break;
  }
  if (stage.length > MAX_STAGE_BYTES)
    throw new Error(
      `Daily puzzle stage at ${blocks} blocks exceeds ${MAX_STAGE_BYTES} bytes after every encoding.`
    );
  return stage;
}

/**
 * The six stages of a stored picture, all WebP at its size: 6, 12, 24, 48 and 96 blocks across,
 * each at most 100 KB, then the stored bytes unchanged. Waits for the server's decode slot.
 * @param {Buffer} stored
 */
export const buildStages = (stored) =>
  inDecodeSlot(async () => {
    const size = await open(stored).metadata();
    const stages = [];
    // One at a time: each decode can hold the whole picture in memory.
    for (const blocks of BLOCK_WIDTHS)
      stages.push(await inBlocks(stored, size, blocks));
    return [...stages, stored];
  });
