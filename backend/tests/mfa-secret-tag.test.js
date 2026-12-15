import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../utils/mfaCrypto.js";

describe("a stored second-factor secret", () => {
  it("is refused when its authentication tag was cut short", () => {
    const [kid, iv, tag, data] = encryptSecret("JBSWY3DPEHPK3PXP").split(".");
    // GCM accepts a prefix of the right tag unless the length is fixed, so 4 bytes could be guessed.
    const short = Buffer.from(tag, "base64url").subarray(0, 4);

    expect(() =>
      decryptSecret([kid, iv, short.toString("base64url"), data].join("."))
    ).toThrow();
  });
});
