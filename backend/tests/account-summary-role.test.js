import { describe, expect, it } from "vitest";
import User from "../models/User.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

describe("the sign-in answer for an account stored with an empty role", () => {
  it("says the account is a user", async () => {
    const owner = await createUser();
    // A raw write: the schema enum refuses an empty role through Mongoose.
    await User.collection.updateOne(
      { _id: owner.user._id },
      { $set: { role: "" } }
    );

    const res = await request
      .post("/api/auth/login")
      .send({ username: owner.username, password: owner.password });

    expect(res.status).toBe(200);
    expect(res.body.role).toBe("user");
  });
});
