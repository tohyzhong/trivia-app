import { describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import runSchedulers from "../utils/tasks.js";

const jobs = vi.hoisted(() => []);
vi.mock("node-cron", () => ({
  default: { schedule: (when, run) => jobs.push({ when, run }) }
}));

const classic = (n, extra = {}) => ({
  question: `Classic ${n}?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category: "General",
  difficulty: 1,
  ...extra
});

describe("the scheduled jobs", () => {
  it("delete the retired questions that no match uses every 30 minutes, and keep the others", async () => {
    await ClassicQuestion.create([
      classic(1, { retired: true }),
      classic(2, { approved: true })
    ]);
    runSchedulers();

    const everyHalfHour = jobs.filter((job) => job.when === "*/30 * * * *");
    for (const job of everyHalfHour) await job.run();

    expect(everyHalfHour.length).toBeGreaterThan(0);
    const left = await ClassicQuestion.find().lean();
    expect(left.map((q) => q.question)).toEqual(["Classic 2?"]);
  });
});
