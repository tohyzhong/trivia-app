import AuditLog from "../../models/AuditLog.js";
import TwentyQMeme from "../../models/TwentyQMeme.js";
import { request } from "./testApp.js";
import { fixtures } from "./users.js";

const MEMES = "/api/twentyq-memes";
export const DESCRIPTION =
  "A real cat whose permanent frown made her famous after a 2012 post.";

export const body = (extra = {}) => ({
  name: "Grumpy Cat",
  aliases: ["grumpy kitty", "tardar sauce"],
  description: DESCRIPTION,
  ...extra
});

export const as = (user, method, path = "") =>
  request[method](MEMES + path).set("Cookie", user.cookie);
export const create = (extra) => as(fixtures.admin, "post").send(body(extra));
export const added = async (extra) => (await create(extra)).body.meme;
/** A save of the meme as it was just read; `extra` overrides what is sent. */
export const change = (meme, extra, user = fixtures.admin) =>
  as(user, "put", `/${meme._id}`).send(
    body({ approved: true, __v: meme.__v, ...extra })
  );
export const found = (id) => TwentyQMeme.findById(id).lean();
export const auditRows = () => AuditLog.find({}).lean();
export const aliases = (count) =>
  Array.from({ length: count }, (_, i) => `alias ${i}`);
