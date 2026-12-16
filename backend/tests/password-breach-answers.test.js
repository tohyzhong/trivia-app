import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isBreached } from "../utils/password.js";

const PLAIN = "correct horse battery";
const HIT = `${createHash("sha1").update(PLAIN).digest("hex").toUpperCase().slice(5)}:12`;
const OTHER = "0018A45C4D1DEF81644B54AB7F969B88D65:1";

const answer = (body, init) =>
  vi.stubGlobal("fetch", async () => new Response(body, init));

afterEach(() => vi.restoreAllMocks());

describe("isBreached reading a range answer", () => {
  it.each([
    ["its lines end with a line feed only", `${OTHER}\n${HIT}\n`],
    [
      "a blank line comes before the password's row",
      `${OTHER}\r\n\r\n${HIT}\r\n`
    ]
  ])("finds the password when %s", async (_case, body) => {
    answer(body);

    expect(await isBreached(PLAIN)).toBe(true);
  });

  it("does not believe a list that comes with an error status", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    answer(`${HIT}\r\n`, { status: 503 });

    expect(await isBreached(PLAIN)).toBe(false);
  });
});
