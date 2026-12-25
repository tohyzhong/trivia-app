import "./testEnv.js";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { generateSync } from "otplib";
import Profile from "../../models/Profile.js";
import User from "../../models/User.js";
import { clearCategoryCache } from "../../utils/categories.js";
import { encryptSecret } from "../../utils/mfaCrypto.js";
import {
  encryptCookieValue,
  mfaCookieName,
  sessionCookieName,
  signSession
} from "../../utils/session.js";

export const DEFAULT_PASSWORD = "Password1234";
/** The authenticator secret every staff test account holds: the key RFC 6238 uses, in Base32. */
export const STAFF_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // gitleaks:allow (RFC 6238 test key)
const STEP_SECONDS = 30;
// Cost 4 is bcryptjs' minimum: login still verifies the hash, the suite just stays fast.
const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 4);

let sequence = 0;

const emptyStats = () => ({
  classic: { solo: {}, coop: {}, versus: {}, overall: {} },
  knowledge: { solo: {}, coop: {}, versus: {}, overall: {} }
});

/** A session cookie for a stored user: the token the login route would issue for them, second factor included for staff. */
export function cookieFor({ _id, tokenVersion = 0, role = "user" }) {
  const token = signSession({ _id, tokenVersion }, undefined, role !== "user");
  return `${sessionCookieName()}=${encryptCookieValue(token)}`;
}

/**
 * A code of the next time step the server accepts for the account: after the step it took last,
 * and within one step of now, so a 30 s window holds three codes per account. A fourth call throws
 * instead of handing out a code the server would refuse. The last second of a step is waited out,
 * so the window cannot move between this call and the request.
 */
export async function staffCode({ id }) {
  const stepMs = STEP_SECONDS * 1000;
  const left = stepMs - (Date.now() % stepMs);
  if (left < 1000)
    await new Promise((resolve) => setTimeout(resolve, left + 50));

  const { mfa } = await User.findById(id).select("+mfa").lean();
  const now = Math.floor(Date.now() / stepMs);
  const step = Math.max((mfa?.lastStep ?? -1) + 1, now - 1);
  if (step > now + 1)
    throw new Error("staffCode: a 30 s window holds three codes per account");
  return generateSync({ secret: STAFF_SECRET, epoch: step * STEP_SECONDS });
}

/** The response of `send(code)`, called with a fresh staff code of the account. */
export async function sendWithStaffCode(account, send) {
  const res = await send(await staffCode(account));
  // A window's first code is the previous step's, so a step ending before the check expires it.
  const expired =
    res.status === 400 && res.body.message === "That code is not valid.";
  return expired ? send(await staffCode(account)) : res;
}

/**
 * Creates a User and its Profile. Returns the ids and a cookie that belongs to the stored user.
 * `profile` overrides Profile fields; every other option overrides User fields.
 */
export async function createUser({
  username = `player${++sequence}`,
  role = "user",
  email = `${username}@example.test`,
  _id = new mongoose.Types.ObjectId(),
  profile = {},
  ...userFields
} = {}) {
  const user = await User.create({
    _id,
    username,
    email,
    role,
    password: passwordHash,
    previousPasswords: [passwordHash],
    verified: true,
    chatBan: false,
    gameBan: false,
    // A staff account holds a confirmed second factor; pass `mfa: undefined` for one that has none.
    ...(role !== "user" && {
      mfa: { secret: encryptSecret(STAFF_SECRET), enabled: true }
    }),
    ...userFields
  });
  const profileDoc = await Profile.create({
    username,
    profilePicture: "",
    coins: { earned: 0, bought: 0 },
    matchHistory: [],
    leaderboardStats: emptyStats(),
    reports: {},
    ...profile
  });
  return {
    user,
    profile: profileDoc,
    id: String(_id),
    username,
    email,
    password: DEFAULT_PASSWORD,
    cookie: cookieFor(user)
  };
}

// The three cookies every authorisation test needs. Ids are fixed so the cookies exist before the
// database does; seedFixtures() stores the matching rows.
export const fixtures = Object.fromEntries(
  [
    ["admin", "admin", "000000000000000000001000"],
    ["basic", "user", "000000000000000000001001"],
    ["superadmin", "superadmin", "000000000000000000001002"]
  ].map(([username, role, id]) => {
    const email = `${username}@fixture.test`;
    return [
      username,
      {
        id,
        username,
        role,
        email,
        cookie: cookieFor({ _id: id, role })
      }
    ];
  })
);

export async function seedFixtures() {
  for (const { id, username, role, email } of Object.values(fixtures)) {
    await createUser({ _id: id, username, role, email });
  }
}

/** Stores the role users the profile, friend and leaderboard routes are exercised against. */
export async function seedRoleUsers() {
  await createUser({ username: "basic_user", email: "basic@example.com" });
  await createUser({
    username: "admin_user",
    email: "admin@example.com",
    role: "admin"
  });
  await createUser({
    username: "superadmin_user",
    email: "superadmin@example.com",
    role: "superadmin",
    profile: {
      profilePicture: "test.jpg",
      leaderboardStats: {
        classic: {
          overall: {
            overall: {
              correct: 20,
              total: 50,
              wonMatches: 5,
              totalMatches: 10,
              score: 1234
            }
          }
        },
        knowledge: {
          overall: {
            overall: {
              correct: 10,
              total: 20,
              wonMatches: 2,
              totalMatches: 4,
              score: 567
            }
          }
        }
      }
    }
  });
}

/** The `name=value` pair of the cookie a response sets under `name`, or undefined. */
export const cookieNamed = (res, name) =>
  res.headers["set-cookie"]
    ?.find((cookie) => cookie.startsWith(`${name}=`))
    ?.split(";")[0];

/** Starts a guest session through the real route and returns its name and cookie. */
export async function guestSession(request) {
  const res = await request.post("/api/auth/guest");
  if (res.status !== 200) throw new Error(`guest session: ${res.status}`);
  return {
    username: res.body.username,
    cookie: cookieNamed(res, sessionCookieName())
  };
}

/** Logs in through the real routes, the code step included for staff, and returns the session cookie. */
export async function loginAs(
  request,
  { username, password = DEFAULT_PASSWORD }
) {
  const res = await request
    .post("/api/auth/login")
    .send({ username, password });
  if (res.status !== 200)
    throw new Error(`login ${username} failed: ${res.status}`);
  if (res.body.mfa !== "code") return cookieNamed(res, sessionCookieName());

  const { _id } = await User.findOne({ username }).lean();
  const pending = cookieNamed(res, mfaCookieName());
  const verified = await sendWithStaffCode({ id: _id }, (code) =>
    request.post("/api/mfa/verify").set("Cookie", pending).send({ code })
  );
  if (verified.status !== 200)
    throw new Error(`second factor of ${username} failed: ${verified.status}`);
  return cookieNamed(verified, sessionCookieName());
}

/** Empties every collection (indexes stay) and stores the fixture users again. */
export async function resetDb() {
  clearCategoryCache();
  await Promise.all(
    Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))
  );
  await seedFixtures();
}
