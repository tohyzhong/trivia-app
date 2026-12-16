import { describe, expect, it } from "vitest";
import AuditLog from "../models/AuditLog.js";
import User from "../models/User.js";
import { audited } from "../utils/audit.js";
import { createUser } from "./helpers/users.js";

const req = { id: "req-1", user: { username: "mod", role: "admin" } };

describe("audited", () => {
  it("undoes both the change and its row when the work fails after the row is written", async () => {
    const target = await createUser();

    const run = audited(req, async (txn, record) => {
      await User.updateOne(
        { _id: target.id },
        { $set: { chatBan: true } },
        { session: txn }
      );
      await record({ action: "chat_ban", target: target.username });
      throw new Error("later step failed");
    });

    await expect(run).rejects.toThrow("later step failed");
    expect(await AuditLog.countDocuments()).toBe(0);
    expect((await User.findById(target.id)).chatBan).toBe(false);
  });

  it("stores an empty detail for an entry that gives none", async () => {
    await audited(req, (_txn, record) =>
      record({ action: "unban", target: "someone" })
    );

    const [row] = await AuditLog.find().lean();
    expect(row).toMatchObject({
      actor: "mod",
      actorRole: "admin",
      detail: ""
    });
  });
});
