import { describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const login = (body, ip) =>
  request.post("/api/auth/login").set("X-Forwarded-For", ip).send(body);

describe("the login count of one account", () => {
  it("is shared by every spelling of the username that differs in case or surrounding spaces", async () => {
    const spellings = ["victim", " victim", "VICTIM", "victim ", " Victim "];

    const statuses = [];
    for (let i = 0; i < 10; i++)
      statuses.push(
        (
          await login(
            { username: spellings[i % 5], password: "x" },
            `10.5.0.${i}`
          )
        ).status
      );
    const eleventh = await login(
      { username: "  victim  ", password: "x" },
      "10.5.1.1"
    );

    expect(statuses).not.toContain(429);
    expect(eleventh.status).toBe(429);
  });

  it("keeps a login the server answered 400 on the count", async () => {
    const statuses = [];
    for (let i = 0; i < 10; i++)
      statuses.push(
        (await login({ username: "victim" }, `10.5.2.${i}`)).status
      );
    const eleventh = await login({ username: "victim" }, "10.5.3.1");

    expect(statuses).toEqual(Array(10).fill(400));
    expect(eleventh.status).toBe(429);
  });
});

describe("the limit on a route that costs mail", () => {
  it.each([
    ["register", "/api/auth/register", undefined, 10],
    [
      "send-verification-email",
      "/api/auth/send-verification-email",
      undefined,
      10
    ],
    ["profile report", "/api/profile/report", fixtures.basic.cookie, 10],
    ["question report", "/api/question-reports", fixtures.basic.cookie, 10],
    ["change-email", "/api/settings/change-email", fixtures.basic.cookie, 3],
    [
      "change-password",
      "/api/settings/change-password",
      fixtures.basic.cookie,
      3
    ],
    ["delete-account", "/api/settings/delete-account", fixtures.basic.cookie, 3]
  ])(
    "answers 429 to call %s after its hourly limit, whether or not it would send mail",
    async (_, path, cookie, limit) => {
      const call = () => {
        const req = request.post(path).set("X-Forwarded-For", "10.6.0.1");
        return (cookie ? req.set("Cookie", cookie) : req).send({});
      };

      const statuses = [];
      for (let i = 0; i < limit + 1; i++) statuses.push((await call()).status);

      expect(statuses.slice(0, limit)).not.toContain(429);
      expect(statuses[limit]).toBe(429);
    }
  );
});

describe("a password reset for an address nobody owns", () => {
  it("is counted per address like one for a real account", async () => {
    const statuses = [];
    for (let i = 0; i < 4; i++)
      statuses.push(
        (
          await request
            .post("/api/auth/forgotpassword")
            .set("X-Forwarded-For", `10.8.0.${i}`)
            .send({ email: "Nobody@example.test" })
        ).status
      );

    expect(statuses.slice(0, 3)).not.toContain(429);
    expect(statuses[3]).toBe(429);
  });
});
