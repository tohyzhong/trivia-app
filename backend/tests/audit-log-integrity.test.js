import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import { signLink } from "../utils/links.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures } from "./helpers/users.js";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const asStaff = (method, path, fixture = fixtures.admin) =>
  request[method](path).set("Cookie", fixture.cookie);

const rowsOf = (action) => AuditLog.find({ action }).lean();

async function storedQuestion(contributor) {
  const question = await ClassicQuestion.create({
    question: "What is 1 + 1?",
    options: ["1", "2", "3", "4"],
    correctOption: 2,
    explanation: "1 + 1 equals 2.",
    category: "Community",
    difficulty: 1,
    approved: false,
    createdBy: contributor.username
  });
  return String(question._id);
}

describe("a role change", () => {
  const demote = (peer) =>
    staffRequest(
      "put",
      `/api/profile/updaterole/${peer.username}`,
      fixtures.superadmin.cookie,
      { role: "admin" }
    );

  it("changes nothing and leaves no row when the last-superadmin check fails", async () => {
    const peer = await createUser({ role: "superadmin" });
    vi.spyOn(User, "exists").mockRejectedValueOnce(new Error("db down"));

    const res = await demote(peer);

    expect(res.status).toBe(500);
    expect((await User.findById(peer.id)).role).toBe("superadmin");
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it("is refused before anything is written when it would leave no superadmin", async () => {
    const peer = await createUser({ role: "superadmin" });
    // Another demotion took the last other superadmin since the request was checked.
    vi.spyOn(User, "exists").mockResolvedValueOnce(null);

    const res = await demote(peer);

    expect(res.status).toBe(409);
    const stored = await User.findById(peer.id);
    expect([stored.role, stored.tokenVersion ?? 0]).toEqual(["superadmin", 0]);
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});

describe("an account deletion", () => {
  it("is refused before anything is written when it would leave no superadmin", async () => {
    const owner = await createUser({ role: "superadmin" });
    // The first check passes (another superadmin); that one is gone by the time of the second.
    vi.spyOn(User, "exists")
      .mockResolvedValueOnce({ _id: "another" })
      .mockResolvedValueOnce(null);

    const res = await request.post("/api/settings/verify-action").send({
      action: "delete-account",
      token: signLink(
        "delete-account",
        { sub: owner.id, email: owner.email },
        "1h"
      )
    });

    expect(res.status).toBe(409);
    expect(await User.findById(owner.id)).not.toBeNull();
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});

describe("a question rejected or deleted", () => {
  it.each([
    ["reject", "reject"],
    ["delete", "delete"]
  ])(
    "leaves its %s row when the clean-up after the question is retired fails",
    async (verb) => {
      const id = await storedQuestion(await createUser());
      vi.spyOn(Lobby, "exists").mockRejectedValueOnce(new Error("db down"));

      const res = await asStaff(
        "delete",
        `/api/questions/${verb}-classic/${id}`
      ).send({ reason: "off topic" });

      expect(res.status).toBe(500);
      expect(await rowsOf(`question_${verb}`)).toHaveLength(1);
    }
  );
});
