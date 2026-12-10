import { afterEach, describe, expect, it, vi } from "vitest";
import { signingKeys } from "../config.js";
import { signingSecrets } from "../utils/session.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signingKeys", () => {
  it.each([
    ["a list, newest first", { JWT_SECRETS: "new,old" }, ["new", "old"]],
    [
      "a list with spaces and empty entries",
      { JWT_SECRETS: " new , ,old,, " },
      ["new", "old"]
    ],
    [
      "the list before the single secret",
      { JWT_SECRETS: "listed", JWT_SECRET: "single" },
      ["listed"]
    ],
    [
      "the single secret exactly as written, spaces included, when the list is empty or blank",
      { JWT_SECRETS: " , ", JWT_SECRET: " single " },
      [" single "]
    ],
    ["no key when neither is set", {}, []],
    ["no key when both are blank", { JWT_SECRETS: " ", JWT_SECRET: "  " }, []]
  ])("reads %s", (_name, env, keys) => {
    expect(signingKeys(env)).toEqual(keys);
  });
});

describe("signingSecrets", () => {
  it("answers the keys the boot check reads, from the process environment", () => {
    vi.stubEnv("JWT_SECRETS", " new , ,old ");
    vi.stubEnv("JWT_SECRET", "single");

    expect(signingSecrets()).toEqual(signingKeys(process.env));
    expect(signingSecrets()).toEqual(["new", "old"]);
  });
});
