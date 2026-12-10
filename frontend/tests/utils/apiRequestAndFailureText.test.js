import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../../src/utils/api.ts";

// A fetch reply. `body` is the parsed JSON; when it is undefined the body is not JSON and `rawText` is what it holds.
const reply = (status, body, rawText = "") => ({
  ok: status >= 200 && status < 300,
  status,
  json: () =>
    body === undefined
      ? Promise.reject(new SyntaxError("not json"))
      : Promise.resolve(body),
  clone: () => ({ text: () => Promise.resolve(rawText) })
});

const failureOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("the call did not fail");
};

beforeEach(() => {
  global.fetch = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe("api request", () => {
  it("sends neither a body nor a content type when it has no body", async () => {
    global.fetch.mockResolvedValue(reply(200, {}));

    await api("/api/profile");

    const [, options] = global.fetch.mock.calls[0];
    expect(options).not.toHaveProperty("headers");
    expect(options).not.toHaveProperty("body");
  });

  it("starts already cancelled when the caller's signal is cancelled before the call", async () => {
    global.fetch.mockResolvedValue(reply(200, {}));
    const caller = new AbortController();
    caller.abort("page left");

    await api("/api/profile", { signal: caller.signal });

    const { signal } = global.fetch.mock.calls[0][1];
    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBe("page left");
  });

  it("reports an unreachable server when the failure carries no detail", async () => {
    global.fetch.mockRejectedValue(undefined);

    const error = await failureOf(api("/api/profile"));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.message).toBe(
      "Could not reach the server. Check your connection and try again."
    );
  });
});

describe("api failure wording", () => {
  it("says the request failed when the server and the caller give no wording", async () => {
    global.fetch.mockResolvedValue(reply(500, {}));

    const error = await failureOf(api("/api/profile"));

    expect(error.message).toBe("Request failed");
  });

  it("shows a plain-text failure without the whitespace around it", async () => {
    global.fetch.mockResolvedValue(reply(502, undefined, " Bad Gateway\n"));

    const error = await failureOf(api("/api/profile", { fallback: "Oops" }));

    expect(error.message).toBe("Bad Gateway");
    expect(error.status).toBe(502);
  });

  it.each([
    ["200 characters", 200, "x".repeat(200)],
    ["201 characters", 201, "Oops"]
  ])(
    "shows a plain-text failure of %s only if it is short",
    async (_, length, shown) => {
      global.fetch.mockResolvedValue(reply(502, undefined, "x".repeat(length)));

      const error = await failureOf(api("/api/profile", { fallback: "Oops" }));

      expect(error.message).toBe(shown);
    }
  );

  it("does not show the text of a successful reply that is not JSON", async () => {
    global.fetch.mockResolvedValue(reply(200, undefined, "OK"));

    const error = await failureOf(api("/api/profile", { fallback: "Oops" }));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(200);
    expect(error.message).toBe("Oops");
  });

  it("treats a successful reply of only whitespace as empty", async () => {
    global.fetch.mockResolvedValue(reply(200, undefined, " \n "));

    await expect(api("/api/profile")).resolves.toBeNull();
  });

  it("falls back to the caller's wording when the reply body cannot be read", async () => {
    const unreadable = (status) => ({
      ...reply(status, undefined),
      clone: () => ({ text: () => Promise.reject(new Error("stream broke")) })
    });

    global.fetch.mockResolvedValueOnce(unreadable(500));
    const error = await failureOf(api("/api/profile", { fallback: "Oops" }));
    global.fetch.mockResolvedValueOnce(unreadable(204));

    expect(error.message).toBe("Oops");
    await expect(api("/api/profile")).resolves.toBeNull();
  });
});
