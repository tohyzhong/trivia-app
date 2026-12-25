// Replies of the trends service as the tests stub them.
import FIXTURE from "../../scripts/fixtures/imgflip-get-memes.json" with { type: "json" };

export const MEMES = FIXTURE.data.memes;

export const jsonReply = (body, init = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    headers: { "content-type": "application/json; charset=utf-8" },
    ...init
  });
export const envelope = (memes) => ({ success: true, data: { memes } });
export const replying = (memes) =>
  vi.fn(async () => jsonReply(envelope(memes)));

export const oneId = MEMES.slice(0, 20).map(({ name }) => ({ id: "7", name }));
export const marker = "MARKER-FROM-REPLY";
export const padded = (bytes) => {
  const text = JSON.stringify(envelope(MEMES));
  return text + " ".repeat(bytes - Buffer.byteLength(text));
};
export const refused = [
  ["a 500", () => jsonReply(envelope(MEMES), { status: 500 })],
  [
    "a type that is not JSON",
    () =>
      new Response(JSON.stringify(envelope(MEMES)), {
        headers: { "content-type": "text/html" }
      })
  ],
  ["a body of 524,289 bytes", () => jsonReply(padded(524_289))],
  ["text that is not JSON", () => jsonReply(`<html>${marker}`)],
  ["success: false", () => jsonReply({ ...envelope(MEMES), success: false })],
  ["201 entries", () => jsonReply(envelope([...MEMES, ...MEMES, MEMES[0]]))]
];
// A real fetch follows a redirect unless told not to; so does this stand-in.
export const redirected = async (_url, { redirect }) => {
  if (redirect === "error") throw new TypeError("fetch failed");
  return jsonReply(envelope(MEMES));
};
