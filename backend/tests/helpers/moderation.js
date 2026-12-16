import jwt from "jsonwebtoken";
import { request } from "./testApp.js";
import { sendWithStaffCode } from "./users.js";

/**
 * A ban, chat ban or role change from the account behind `cookie`, carrying the fresh
 * second-factor code those routes need.
 */
export async function staffRequest(method, path, cookie, body) {
  const { sub } = jwt.decode(cookie.split("=")[1]);
  return sendWithStaffCode({ id: sub }, (mfaCode) =>
    request[method](path)
      .set("Cookie", cookie)
      .send({ ...body, mfaCode })
  );
}
