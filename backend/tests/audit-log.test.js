import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Friend from "../models/Friend.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { apiRouters } from "../server.js";
import { passwordTail, signLink } from "../utils/links.js";
import { moderate } from "./helpers/accountRequests.js";
import { mail } from "./helpers/fakes.js";
import { deliver, sessionEvent } from "./helpers/stripeWebhook.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures } from "./helpers/users.js";

const DAYS_KEPT = 400;

beforeEach(() => {
  // Every mail fails: an action must still leave its row and answer.
  vi.spyOn(mail.transport, "sendMail").mockRejectedValue(
    new Error("smtp down")
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const asStaff = (method, path, fixture = fixtures.admin) =>
  request[method](path).set("Cookie", fixture.cookie);

const verifyAction = (action, claims) =>
  request.post("/api/settings/verify-action").send({
    action,
    token: signLink(action, claims, "1h"),
    ...(action === "change-password" && { newPassword: "Fresh-Pass-7391" })
  });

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

// Each case performs one audited action through its real route and names the row it must leave.
const CASES = {
  role_change: async () => {
    const target = await createUser();
    return {
      res: await staffRequest(
        "put",
        `/api/profile/updaterole/${target.username}`,
        fixtures.superadmin.cookie,
        { role: "admin" }
      ),
      row: {
        actor: "superadmin",
        actorRole: "superadmin",
        target: target.username,
        detail: "user to admin"
      }
    };
  },
  ban: async () => {
    const target = await createUser();
    return {
      res: await moderate("ban", target.username),
      row: {
        actor: "admin",
        actorRole: "admin",
        target: target.username,
        detail: "test"
      }
    };
  },
  unban: async () => {
    const target = await createUser({ gameBan: true });
    return {
      res: await moderate("ban", target.username, true),
      row: { actor: "admin", target: target.username }
    };
  },
  chat_ban: async () => {
    const target = await createUser();
    return {
      res: await moderate("chatban", target.username),
      row: { actor: "admin", target: target.username }
    };
  },
  question_approve: async () => {
    const id = await storedQuestion(await createUser());
    return {
      res: await asStaff("put", `/api/questions/approve-classic/${id}`).send({
        category: "Math",
        difficulty: 2
      }),
      row: { actor: "admin", actorRole: "admin", target: `classic:${id}` }
    };
  },
  question_reject: async () => {
    const id = await storedQuestion(await createUser());
    return {
      res: await asStaff("delete", `/api/questions/reject-classic/${id}`).send({
        reason: "off topic"
      }),
      row: { actor: "admin", target: `classic:${id}`, detail: "off topic" }
    };
  },
  question_delete: async () => {
    const id = await storedQuestion(await createUser());
    return {
      res: await asStaff("delete", `/api/questions/delete-classic/${id}`).send({
        reason: "outdated"
      }),
      row: { actor: "admin", target: `classic:${id}`, detail: "outdated" }
    };
  },
  question_update: async () => {
    const id = await storedQuestion(await createUser());
    return {
      res: await asStaff("put", `/api/questions/update-classic/${id}`).send({
        question: "What is 1 + 1?",
        options: ["1", "2", "3", "4"],
        correctOption: 2,
        explanation: "1 + 1 equals 2.",
        category: "Community",
        difficulty: 3
      }),
      row: {
        actor: "admin",
        target: `classic:${id}`,
        detail: "changed difficulty"
      }
    };
  },
  password_change: async () => {
    const owner = await createUser();
    return {
      res: await verifyAction("change-password", {
        sub: owner.id,
        ph: passwordTail(owner.user),
        email: owner.email
      }),
      row: { actor: owner.username, actorRole: "user", target: owner.username }
    };
  },
  email_change: async () => {
    const owner = await createUser({ email: "janet.doe@example.com" });
    return {
      res: await verifyAction("change-email", {
        sub: owner.id,
        email: owner.email,
        ph: passwordTail(owner.user),
        newEmail: "new.janet@example.org"
      }),
      row: {
        actor: owner.username,
        target: owner.username,
        detail: "from j***@example.com to n***@example.org"
      }
    };
  },
  account_delete: async () => {
    const owner = await createUser();
    return {
      res: await verifyAction("delete-account", {
        sub: owner.id,
        email: owner.email
      }),
      row: { actor: owner.username, target: owner.username }
    };
  },
  coin_credit: async () => {
    const buyer = await createUser({ username: "buyer" });
    const event = sessionEvent(buyer);
    return {
      res: await deliver(event),
      row: {
        actor: "stripe",
        actorRole: "system",
        target: "buyer",
        detail: `100 coins, ${event.data.object.id}`
      }
    };
  }
};

describe("an audited action", () => {
  it.each(Object.keys(CASES))(
    "%s leaves exactly one row with the request id, even when every mail fails",
    async (action) => {
      const { res, row } = await CASES[action]();

      expect(res.status).toBe(200);
      const rows = await AuditLog.find().lean();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ ...row, action });
      expect(rows[0].reqId).toBe(res.headers["x-request-id"]);
      expect(rows[0].at).toBeInstanceOf(Date);
    }
  );

  it("is written before the first mail goes out", async () => {
    const target = await createUser();
    const rowsAtFirstMail = [];
    mail.transport.sendMail.mockImplementation(async () => {
      rowsAtFirstMail.push(await AuditLog.countDocuments());
      throw new Error("smtp down");
    });

    await moderate("ban", target.username);

    expect(rowsAtFirstMail[0]).toBe(1);
  });

  it("is written as soon as a game ban is stored, even when the lobby clean-up after it fails", async () => {
    const target = await createUser();
    vi.spyOn(Lobby.collection, "updateMany").mockRejectedValueOnce(
      new Error("db down")
    );

    const res = await moderate("ban", target.username);

    expect(res.status).toBe(500);
    expect((await User.findById(target.id)).gameBan).toBe(true);
    expect(await AuditLog.countDocuments({ action: "ban" })).toBe(1);
  });

  it("is not written when a clean-up step of an account deletion fails: the account and its data stay and the link works again", async () => {
    const owner = await createUser();
    const claims = { sub: owner.id, email: owner.email };
    const token = signLink("delete-account", claims, "1h");
    const confirm = () =>
      request
        .post("/api/settings/verify-action")
        .send({ action: "delete-account", token });
    vi.spyOn(Friend, "deleteMany").mockRejectedValueOnce(new Error("db down"));

    const failed = await confirm();

    expect(failed.status).toBe(500);
    expect(await User.findById(owner.id)).not.toBeNull();
    // The profile is removed before the step that failed, so it shows the removal was undone.
    expect(await Profile.findById(owner.profile._id)).not.toBeNull();
    expect(await AuditLog.countDocuments()).toBe(0);

    expect((await confirm()).status).toBe(200);
    expect(await User.findById(owner.id)).toBeNull();
    expect(await AuditLog.countDocuments({ action: "account_delete" })).toBe(1);
  });

  it.each(Object.keys(CASES).filter((action) => action !== "coin_credit"))(
    "%s answers 500 and leaves no row when its row cannot be written",
    async (action) => {
      vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

      const { res } = await CASES[action]();

      expect(res.status).toBe(500);
      expect(await AuditLog.countDocuments()).toBe(0);
    }
  );

  it("undoes a role change, a ban and a chat ban whose row cannot be written", async () => {
    const promoted = await createUser();
    const banned = await createUser();
    const muted = await createUser();
    vi.spyOn(AuditLog, "create").mockRejectedValue(new Error("db down"));

    await staffRequest(
      "put",
      `/api/profile/updaterole/${promoted.username}`,
      fixtures.superadmin.cookie,
      { role: "admin" }
    );
    await moderate("ban", banned.username);
    await moderate("chatban", muted.username);

    const stored = await User.find({
      _id: { $in: [promoted.id, banned.id, muted.id] }
    }).lean();
    const byId = Object.fromEntries(stored.map((u) => [String(u._id), u]));
    expect(byId[promoted.id].role).toBe("user");
    expect(byId[promoted.id].tokenVersion ?? 0).toBe(0);
    expect(byId[banned.id].gameBan).toBeFalsy();
    expect(byId[muted.id].chatBan).toBeFalsy();
  });

  it("undoes an approved question, a deleted account and a changed email whose row cannot be written", async () => {
    const contributor = await createUser();
    const id = await storedQuestion(contributor);
    const owner = await createUser({ email: "janet.doe@example.com" });
    const leaver = await createUser();
    vi.spyOn(AuditLog, "create").mockRejectedValue(new Error("db down"));

    await asStaff("put", `/api/questions/approve-classic/${id}`).send({
      category: "Math",
      difficulty: 2
    });
    await verifyAction("change-email", {
      sub: owner.id,
      email: owner.email,
      ph: passwordTail(owner.user),
      newEmail: "new.janet@example.org"
    });
    await verifyAction("delete-account", {
      sub: leaver.id,
      email: leaver.email
    });

    expect((await ClassicQuestion.findById(id)).approved).toBe(false);
    expect((await User.findById(owner.id)).email).toBe("janet.doe@example.com");
    expect(await User.findById(leaver.id)).not.toBeNull();
  });

  it("is not written for a refused action", async () => {
    const peer = await createUser({ role: "admin" });

    const res = await moderate("ban", peer.username);

    expect(res.status).toBe(403);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it("cuts a long reason to 300 characters instead of losing the row", async () => {
    const target = await createUser();

    const res = await staffRequest(
      "post",
      "/api/profile/ban",
      fixtures.admin.cookie,
      {
        bannedUser: target.username,
        reason: "x".repeat(500),
        unban: false
      }
    );

    expect(res.status).toBe(200);
    expect((await AuditLog.findOne().lean()).detail).toHaveLength(300);
  });

  it("is written once for a payment delivered twice, and not for one that credits nothing", async () => {
    const buyer = await createUser({ username: "buyer" });
    const event = sessionEvent(buyer);
    await deliver(event);
    await deliver(event);
    await deliver(sessionEvent(buyer, { amount_total: 1 }));

    expect(await AuditLog.countDocuments({ action: "coin_credit" })).toBe(1);
    expect(await AuditLog.countDocuments()).toBe(1);
  });
});

describe("the audit trail", () => {
  it("expires rows after about 400 days", async () => {
    const indexes = await AuditLog.collection.indexes();

    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { at: 1 },
        expireAfterSeconds: DAYS_KEPT * 24 * 60 * 60
      })
    );
  });

  it("has no route that reads, changes or deletes it", async () => {
    await AuditLog.create({
      actor: "a",
      actorRole: "admin",
      action: "ban",
      target: "t",
      reqId: "r"
    });
    const declared = Object.entries(apiRouters).flatMap(([mount, router]) => [
      mount,
      ...router.stack.filter((layer) => layer.route).map((l) => l.route.path)
    ]);
    expect(declared.filter((path) => /audit/i.test(path))).toEqual([]);

    for (const method of ["get", "post", "put", "patch", "delete"]) {
      for (const path of ["/api/audit", "/api/audit-log", "/api/admin/audit"]) {
        const res = await asStaff(method, path, fixtures.superadmin).send({});
        expect(res.status).toBe(404);
      }
    }
    expect(await AuditLog.countDocuments()).toBe(1);
  });
});
