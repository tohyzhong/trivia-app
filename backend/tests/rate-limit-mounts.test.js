import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { request } from "./helpers/testApp.js";
import { createUser, guestSession } from "./helpers/users.js";

// The bursts run against the real routes with the limits the server ships: every window here is
// an hour or more, so no test waits for one to end.

// A classic lobby create draws its start category from the bank, which a fresh database lacks.
const seedCategory = () =>
  ClassicQuestion.create({
    question: "Warm-up?",
    options: ["A", "B", "C", "D"],
    correctOption: 1,
    explanation: "Because.",
    category: "General",
    difficulty: 1,
    approved: true
  });

describe("the guest session limit", () => {
  const start = (ip) =>
    request.post("/api/auth/guest").set("X-Forwarded-For", ip);

  it("answers 429 to the 6th guest session from one address, and counts addresses apart", async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await start("10.9.0.1")).status);

    expect(statuses.slice(0, 5)).not.toContain(429);
    expect(statuses[5]).toBe(429);
    expect((await start("10.9.0.2")).status).not.toBe(429);
  });
});

describe("the guest lobby limit", () => {
  // A guest cannot create while in a lobby, so each create leaves the previous one first. A
  // refused create costs nothing, so a 409 would never fill the budget.
  const solo = async (path, type, cookie, username) => {
    const created = await request
      .post(path)
      .set("Cookie", cookie)
      .send({ gameType: type, player: username });
    if (created.status === 201)
      await request
        .post(`/api/lobby/leave/${created.body.lobbyId}`)
        .set("Cookie", cookie)
        .send({});
    return created.status;
  };

  it("answers 429 to a guest's 21st lobby create in an hour, and does not count an account's", async () => {
    await seedCategory();
    const guest = await guestSession(request);
    const statuses = [];
    for (let i = 0; i < 21; i++)
      statuses.push(
        await solo(
          "/api/lobby/create",
          "solo-classic",
          guest.cookie,
          guest.username
        )
      );

    expect(statuses.slice(0, 20)).not.toContain(429);
    expect(statuses[20]).toBe(429);

    const account = await createUser();
    const created = await request
      .post("/api/lobby/create")
      .set("Cookie", account.cookie)
      .send({ gameType: "solo-classic", player: account.username });
    expect(created.status).toBe(201);
  });

  it("answers 429 to a guest's 21st knowledge lobby create in an hour", async () => {
    const guest = await guestSession(request);
    const statuses = [];
    for (let i = 0; i < 21; i++)
      statuses.push(
        await solo(
          "/api/knowledgelobby/create",
          "solo-knowledge",
          guest.cookie,
          guest.username
        )
      );

    expect(statuses.slice(0, 20)).not.toContain(429);
    expect(statuses[20]).toBe(429);
  });

  it("does not count a refused create against the guest's budget", async () => {
    await seedCategory();
    const guest = await guestSession(request);
    const refused = () =>
      request.post("/api/lobby/create").set("Cookie", guest.cookie).send({});
    for (let i = 0; i < 20; i++) expect((await refused()).status).toBe(400);

    const ok = await request
      .post("/api/lobby/create")
      .set("Cookie", guest.cookie)
      .send({ gameType: "solo-classic", player: guest.username });
    expect(ok.status).toBe(201);
  });
});

describe("the room code limit", () => {
  const look = (cookie) =>
    request.get("/api/lobby/code/ABCD12").set("Cookie", cookie);

  it("answers 429 to an account's 21st look in 15 minutes, and counts accounts apart", async () => {
    const [first, second] = await Promise.all([createUser(), createUser()]);

    const statuses = [];
    for (let i = 0; i < 21; i++)
      statuses.push((await look(first.cookie)).status);

    expect(statuses.slice(0, 20)).not.toContain(429);
    expect(statuses[20]).toBe(429);
    expect((await look(second.cookie)).status).not.toBe(429);
  });
});

describe("the upload budget and the paths it counts", () => {
  const post = (account, path) =>
    request.post(path).set("Cookie", account.cookie).send({});

  it.each([
    // The upload route itself, under its other spelling, is throttled like the plain path.
    ["the plain path with a trailing slash", "/api/pictures/profile/", true],
    // No other spelling of it is: none may fill the upload budget.
    ["a deeper path", "/api/pictures/profile/x", false],
    ["a path that merely ends like one", "/api/x/api/pictures/profile", false]
  ])(
    "%s is classified like an upload exactly when it is one",
    async (_name, path, throttled) => {
      const account = await createUser();

      const statuses = [];
      for (let i = 0; i < 21; i++)
        statuses.push((await post(account, path)).status);

      if (throttled) {
        expect(statuses.slice(0, 20)).not.toContain(429);
        expect(statuses[20]).toBe(429);
      } else {
        expect(statuses).toEqual(Array(21).fill(404));
        // The spellings that are not uploads left the account's upload budget intact.
        const real = await post(account, "/api/pictures/profile");
        expect(real.status).toBe(415);
      }
    }
  );
});
