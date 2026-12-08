import "./testEnv.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Profile from "../../models/Profile.js";
import User from "../../models/User.js";

export const DEFAULT_PASSWORD = "Password1";
// Cost 4 is bcryptjs' minimum: login still verifies the hash, the suite just stays fast.
const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 4);

let sequence = 0;

const emptyStats = () => ({
  classic: { solo: {}, coop: {}, versus: {}, overall: {} },
  knowledge: { solo: {}, coop: {}, versus: {}, overall: {} }
});

/** A session cookie for a user, signed like the login route does. */
export function cookieFor({
  _id,
  username,
  email,
  verified = true,
  chatBan = false,
  gameBan = false,
  role = "user"
}) {
  const token = jwt.sign(
    { id: String(_id), username, email, verified, chatBan, gameBan, role },
    process.env.JWT_SECRET,
    { expiresIn: "24h" }
  );
  return `token=${token}`;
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
    ...userFields
  });
  const profileDoc = await Profile.create({
    username,
    profilePicture: "",
    currency: 0,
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
        cookie: cookieFor({ _id: id, username, email, role })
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

/** Logs in through the real route and returns the session cookie it sets. */
export async function loginAs(
  request,
  { username, password = DEFAULT_PASSWORD }
) {
  const res = await request
    .post("/api/auth/login")
    .send({ username, password });
  if (res.status !== 200)
    throw new Error(`login ${username} failed: ${res.status}`);
  return res.headers["set-cookie"][0].split(";")[0];
}

/** Empties every collection (indexes stay) and stores the fixture users again. */
export async function resetDb() {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))
  );
  await seedFixtures();
}
