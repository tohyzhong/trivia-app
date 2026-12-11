import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { signLink, verifyLink } from "../utils/links.js";
import { signSession } from "../utils/session.js";

describe("links: signing", () => {
  const claims = { sub: "000000000000000000000abc", ph: "x" };

  it("round-trips the claims for the same purpose", () => {
    const token = signLink("reset", claims, "10m");
    expect(verifyLink(token, "reset")).toMatchObject(claims);
  });

  it("refuses a link of another purpose", () => {
    expect(() =>
      verifyLink(signLink("reset", claims, "10m"), "verify")
    ).toThrow();
  });

  it("refuses an expired link", () => {
    expect(() => verifyLink(signLink("reset", claims, -10), "reset")).toThrow();
  });

  it("refuses a session token", () => {
    const session = signSession({ _id: claims.sub, tokenVersion: 0 });
    expect(() => verifyLink(session, "reset")).toThrow();
  });

  it("refuses a token signed with the session key", () => {
    const legacy = jwt.sign(
      { ...claims, purpose: "reset" },
      process.env.JWT_SECRET,
      { expiresIn: "10m" }
    );
    expect(() => verifyLink(legacy, "reset")).toThrow();
  });

  it("refuses a link whose subject is not a single id", () => {
    const token = signLink("reset", { sub: [claims.sub], ph: "x" }, "10m");
    expect(() => verifyLink(token, "reset")).toThrow();
  });

  it("signs with LINK_SECRET when one is set", () => {
    const token = signLink("reset", claims, "10m");
    process.env.LINK_SECRET = "another-link-key";
    try {
      expect(() => verifyLink(token, "reset")).toThrow();
      const own = signLink("reset", claims, "10m");
      expect(verifyLink(own, "reset")).toMatchObject(claims);
    } finally {
      delete process.env.LINK_SECRET;
    }
  });
});
