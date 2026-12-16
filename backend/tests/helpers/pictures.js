// Picture files written byte by byte from the format specifications, so no binary is checked in
// and no image library builds what the image library is tested on.
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import Picture from "../../models/Picture.js";
import { request } from "./testApp.js";

const be16 = (value) => [value >> 8, value & 0xff];
const le16 = (value) => [value & 0xff, value >> 8];
const le32 = (value) => [...le16(value & 0xffff), ...le16(value >>> 16)];
const ascii = (text) => [...Buffer.from(text, "latin1")];

// The CRC-32 of the PNG specification; node:zlib has one only from Node 22.2.
function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

const pngChunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const frame = Buffer.alloc(8);
  frame.writeUInt32BE(data.length, 0);
  frame.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
};

// An 8-bit PNG of zero bytes. `rows` lets a file claim more pixels than its data holds.
function zeroPng(width, height, rows, colourType, channels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = colourType;
  const rowBytes = Math.min(width, 9000) * channels + 1;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(Buffer.alloc(rowBytes * rows))),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

/** A black greyscale PNG. */
export const png = (width, height, rows = height) =>
  zeroPng(width, height, rows, 0, 1);

/** A PNG that is transparent all over. */
export const clearPng = (width, height) => zeroPng(width, height, height, 6, 4);

export const EXIF_MARKER = "SECRET-HOME-ADDRESS";

// A little-endian TIFF block: orientation 6 (turn a quarter clockwise), a description and a GPS
// directory holding a latitude reference.
function exifSegment() {
  const entry = (tag, type, count, value) => [
    ...le16(tag),
    ...le16(type),
    ...le32(count),
    ...value
  ];
  const text = [...ascii(EXIF_MARKER), 0];
  const textAt = 8 + 2 + 3 * 12 + 4;
  const gpsAt = textAt + text.length;
  const tiff = [
    ...ascii("II"),
    ...le16(42),
    ...le32(8),
    ...le16(3),
    ...entry(0x010e, 2, text.length, le32(textAt)),
    ...entry(0x0112, 3, 1, le32(6)),
    ...entry(0x8825, 4, 1, le32(gpsAt)),
    ...le32(0),
    ...text,
    ...le16(1),
    ...entry(0x0001, 2, 2, [...ascii("N"), 0, 0, 0]),
    ...le32(0)
  ];
  const payload = [...ascii("Exif"), 0, 0, ...tiff];
  return [0xff, 0xe1, ...be16(payload.length + 2), ...payload];
}

// One Huffman table with a single one-bit code for the symbol 0.
const huffman = (kind) => [0xff, 0xc4, 0, 20, kind, 1, ...Array(15).fill(0), 0];

/** A flat grey baseline JPEG: every block is two zero bits (no DC change, end of block). */
export function jpeg(width, height, { exif = false } = {}) {
  const bits = 2 * Math.ceil(width / 8) * Math.ceil(height / 8);
  const scan = Array(Math.ceil(bits / 8)).fill(0);
  if (bits % 8) scan[scan.length - 1] = (1 << (8 - (bits % 8))) - 1;
  return Buffer.from([
    0xff,
    0xd8,
    ...(exif ? exifSegment() : []),
    ...[0xff, 0xdb, 0, 67, 0, ...Array(64).fill(1)],
    ...[0xff, 0xc0, 0, 11, 8, ...be16(height), ...be16(width), 1, 1, 0x11, 0],
    ...huffman(0x00),
    ...huffman(0x10),
    ...[0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0],
    ...scan,
    0xff,
    0xd9
  ]);
}

// LZW with a clear code before every pixel, so codes stay three bits wide.
function lzw(pixels, colour) {
  const codes = [...Array(pixels).fill([4, colour]).flat(), 5];
  const bytes = [];
  let pending = 0;
  let size = 0;
  for (const code of codes) {
    pending |= code << size;
    size += 3;
    while (size >= 8) {
      bytes.push(pending & 0xff);
      pending >>= 8;
      size -= 8;
    }
  }
  if (size) bytes.push(pending);
  const blocks = [];
  for (let at = 0; at < bytes.length; at += 255) {
    const block = bytes.slice(at, at + 255);
    blocks.push(block.length, ...block);
  }
  return [2, ...blocks, 0];
}

/** An animated GIF: a red frame, then a blue one. */
export function gif(width, height) {
  const frame = (colour) => [
    ...[0x21, 0xf9, 4, 0, 10, 0, 0, 0],
    ...[0x2c, 0, 0, 0, 0, ...le16(width), ...le16(height), 0],
    ...lzw(width * height, colour)
  ];
  return Buffer.from([
    ...ascii("GIF89a"),
    ...le16(width),
    ...le16(height),
    ...[0x80, 0, 0],
    ...[255, 0, 0, 0, 0, 255],
    ...frame(0),
    ...frame(1),
    0x3b
  ]);
}

// The smallest lossless WebP, one pixel of one colour. Its codes are zero bits per pixel, so the
// same data fills whatever size the header names.
export function webp(width, height) {
  const file = Buffer.from(
    "UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==",
    "base64"
  );
  file.writeUInt32LE(
    ((width - 1) | ((height - 1) << 14) | (1 << 28)) >>> 0,
    21
  );
  return file;
}

const SIZE_OF = {
  VP8X: (data) => [data.readUIntLE(4, 3) + 1, data.readUIntLE(7, 3) + 1],
  "VP8 ": (data) => [
    data.readUInt16LE(6) & 0x3fff,
    data.readUInt16LE(8) & 0x3fff
  ],
  VP8L: (data) => {
    const bits = data.readUInt32LE(1);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
};

/** The chunk names and canvas size of a WebP file, read from its RIFF structure. */
export function webpInfo(file) {
  expect(file.toString("latin1", 0, 4)).toBe("RIFF");
  expect(file.toString("latin1", 8, 12)).toBe("WEBP");
  const chunks = [];
  let size;
  for (let at = 12; at + 8 <= file.length;) {
    const name = file.toString("latin1", at, at + 4);
    const length = file.readUInt32LE(at + 4);
    chunks.push(name);
    size ??= SIZE_OF[name]?.(file.subarray(at + 8, at + 8 + length));
    at += 8 + length + (length % 2);
  }
  return { chunks, width: size[0], height: size[1] };
}

export const sha256 = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");

/** The path of the picture `storedPicture()` stores when it is given nothing. */
export const SEEDED_PICTURE = `/api/pictures/${sha256(webp(1, 1))}.webp`;

/** Stores a picture directly, as an earlier upload would have, and returns its path. */
export async function storedPicture(seed = webp(1, 1), fields = {}) {
  const bytes = Buffer.from(seed);
  await Picture.create({
    _id: sha256(bytes),
    bytes,
    width: 1,
    height: 1,
    kind: "question",
    forQuestion: true,
    ...fields
  });
  return `/api/pictures/${sha256(bytes)}.webp`;
}

// The canvas size a JPEG's first frame header states.
function jpegSize(file) {
  expect([...file.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  for (let at = 2; at + 9 < file.length; at += 2 + file.readUInt16BE(at + 2))
    if (file[at + 1] >= 0xc0 && file[at + 1] <= 0xc2)
      return {
        width: file.readUInt16BE(at + 7),
        height: file.readUInt16BE(at + 5)
      };
  throw new Error("no frame header");
}

/** Checks that a mail shows one attached JPEG, and returns its size. */
export function expectAttachedPicture({ attachments, html }) {
  expect(attachments).toHaveLength(1);
  const [{ cid, contentType, content, filename }] = attachments;
  expect(contentType).toBe("image/jpeg");
  // A mail client opens a saved attachment by its extension.
  expect(filename).toMatch(/\.jpe?g$/);
  expect(html).toContain(`src="cid:${cid}"`);
  return jpegSize(content);
}

export const upload = (kind, account, bytes, type = "image/png") =>
  request
    .post(`/api/pictures/${kind}`)
    .set("Cookie", account.cookie)
    .set("Content-Type", type)
    .send(bytes);
