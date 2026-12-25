import { balanceOf } from "../game/wallet.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Lobby from "../models/Lobby.js";
import Payment from "../models/Payment.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import {
  deliver,
  reversalEvent,
  sessionEvent
} from "./helpers/stripeWebhook.js";
import { signLink } from "../utils/links.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures } from "./helpers/users.js";

let infoLog;
let errorLog;

beforeEach(() => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  infoLog = vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const asStaff = (method, path, fixture = fixtures.admin) =>
  request[method](path).set("Cookie", fixture.cookie);

const rowsOf = (action) => AuditLog.find({ action }).lean();
const coinsOf = async (player) =>
  balanceOf(await Profile.findById(player.profile._id).lean());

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

describe("a coin purchase", () => {
  it("commits its audit row with its coins, so a failed row credits nothing and the redelivery credits once", async () => {
    const buyer = await createUser({ username: "buyer" });
    const event = sessionEvent(buyer);
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const first = await deliver(event);

    expect(first.status).toBe(500);
    expect(await coinsOf(buyer)).toBe(0);
    expect(await Payment.countDocuments()).toBe(0);

    await deliver(event);
    await deliver(event);

    expect(await coinsOf(buyer)).toBe(100);
    expect(await rowsOf("coin_credit")).toHaveLength(1);
  });
});

describe("a refund or dispute", () => {
  it.each([
    ["charge.refunded", "refund"],
    ["charge.dispute.created", "dispute"]
  ])(
    "%s takes the coins back with one audit row and one log line",
    async (type, reason) => {
      const buyer = await createUser({ username: "buyer" });
      const paid = sessionEvent(buyer);
      await deliver(paid);
      const event = reversalEvent(type, paid.data.object.payment_intent);

      const res = await deliver(event);
      await deliver(event);

      const rows = await rowsOf("payment_reversed");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actor: "stripe",
        actorRole: "system",
        target: "buyer",
        reqId: res.headers["x-request-id"]
      });
      const lines = infoLog.mock.calls
        .map(([line]) => JSON.parse(line))
        .filter(({ event: name }) => name === "payment_reversed");
      expect(lines).toEqual([
        expect.objectContaining({
          reason,
          paymentIntent: paid.data.object.payment_intent,
          coins: 100,
          reqId: res.headers["x-request-id"]
        })
      ]);
    }
  );

  it("is not taken back when its audit row cannot be written, and is taken back on the redelivery", async () => {
    const buyer = await createUser({ username: "buyer" });
    const paid = sessionEvent(buyer);
    await deliver(paid);
    const event = reversalEvent(
      "charge.refunded",
      paid.data.object.payment_intent
    );
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    expect((await deliver(event)).status).toBe(500);
    expect(await coinsOf(buyer)).toBe(100);

    await deliver(event);

    expect(await coinsOf(buyer)).toBe(0);
    expect(await rowsOf("payment_reversed")).toHaveLength(1);
  });
});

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
      // The failure is logged, and the reply says the picture is left for the purge.
      expect(errorLog).toHaveBeenCalledWith(expect.any(Error));
      expect(res.body.message).toBe(
        "The question is hidden. Its picture is removed shortly."
      );
    }
  );
});
