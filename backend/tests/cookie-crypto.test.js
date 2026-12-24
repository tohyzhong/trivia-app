import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decryptCookieValue,
  encryptCookieValue
} from "../utils/cookieCrypto.js";

afterEach(() => vi.unstubAllEnvs());

describe("cookie encryption", () => {
  it("round-trips a token and hides it in clear text", () => {
    const plain = "eyJhbGciOiJIUzI1NiJ9.payload.signature";

    const sealed = encryptCookieValue(plain);

    expect(sealed).not.toContain(plain);
    expect(sealed).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(decryptCookieValue(sealed)).toBe(plain);
  });

  it("rejects a tampered value", () => {
    const sealed = encryptCookieValue("secret-token");
    const tampered = sealed.slice(0, -2) + "AA";

    expect(decryptCookieValue(tampered)).toBeNull();
    expect(decryptCookieValue("not-a-sealed-value")).toBeNull();
    expect(decryptCookieValue("")).toBeNull();
  });

  it("opens values sealed under a previous key while it stays listed", () => {
    const sealed = encryptCookieValue("rotating-token");

    vi.stubEnv("JWT_SECRETS", `newest-key, ${process.env.JWT_SECRET}`);

    expect(decryptCookieValue(sealed)).toBe("rotating-token");
  });
});
