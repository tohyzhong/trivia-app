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

beforeEach(() => {
  global.fetch = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("api", () => {
  it("returns the parsed body of a successful call and sends the session cookie", async () => {
    global.fetch.mockResolvedValue(reply(200, { lobbies: [] }));

    await expect(api("/api/lobby/public")).resolves.toEqual({ lobbies: [] });

    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/lobby\/public$/);
    expect(options).toMatchObject({ method: "GET", credentials: "include" });
    expect(options.body).toBeUndefined();
  });

  it("sends a JSON body with the method it is given", async () => {
    global.fetch.mockResolvedValue(reply(200, {}));

    await api("/api/auth/resetpassword", {
      method: "POST",
      body: { token: "t", password: "p" }
    });

    const [, options] = global.fetch.mock.calls[0];
    expect(options.method).toBe("POST");
    expect(options.headers).toMatchObject({
      "Content-Type": "application/json"
    });
    expect(JSON.parse(options.body)).toEqual({ token: "t", password: "p" });
  });

  it.each([
    ["a message", { message: "User is banned" }, "User is banned"],
    ["an error", { error: "Token already used" }, "Token already used"],
    [
      "schema refusals",
      { errors: [{ msg: "Too short" }, { msg: "No digit" }] },
      "Too short\nNo digit"
    ]
  ])(
    "throws an ApiError with the status and %s from the server",
    async (_, body, message) => {
      global.fetch.mockResolvedValue(reply(403, body));

      const failure = await api("/api/x").catch((error) => error);

      expect(failure).toBeInstanceOf(ApiError);
      expect(failure).toMatchObject({ status: 403, message });
    }
  );

  it("uses the caller's wording when the server sends no message", async () => {
    global.fetch.mockResolvedValue(reply(502, {}));

    const failure = await api("/api/x", { fallback: "Could not send" }).catch(
      (error) => error
    );

    expect(failure).toMatchObject({ status: 502, message: "Could not send" });
  });
});

describe("api with a body that is not JSON", () => {
  it("uses a short failure text as the message", async () => {
    global.fetch.mockResolvedValue(reply(502, undefined, "Bad Gateway"));

    const failure = await api("/api/x").catch((error) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 502, message: "Bad Gateway" });
  });

  it.each([
    ["an empty failure body", ""],
    ["an HTML error page", `<html>${"x".repeat(300)}</html>`]
  ])("uses the caller's wording for %s", async (_, rawText) => {
    global.fetch.mockResolvedValue(reply(502, undefined, rawText));

    const failure = await api("/api/x", { fallback: "Try later" }).catch(
      (error) => error
    );

    expect(failure).toMatchObject({ status: 502, message: "Try later" });
  });

  it("resolves to null for a successful empty reply", async () => {
    global.fetch.mockResolvedValue(reply(204, undefined, ""));

    await expect(api("/api/x", { method: "DELETE" })).resolves.toBeNull();
  });

  it("rejects a successful reply that is not JSON", async () => {
    global.fetch.mockResolvedValue(reply(200, undefined, "<html>proxy</html>"));

    await expect(api("/api/x")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("api when the request does not complete", () => {
  it("reports an unreachable server in plain words", async () => {
    global.fetch.mockRejectedValue(new TypeError("Failed to fetch"));

    const failure = await api("/api/x").catch((error) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 0,
      message:
        "Could not reach the server. Check your connection and try again."
    });
  });

  it("gives up on a request that hangs, so a busy button is released", async () => {
    global.fetch.mockImplementation(
      (_, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        })
    );
    vi.useFakeTimers();

    const pending = api("/api/x").catch((error) => error);
    await vi.advanceTimersByTimeAsync(15000);
    const failure = await pending;
    vi.useRealTimers();

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 0,
      message: "The server took too long to respond. Try again."
    });
  });

  describe("with a signal of the caller", () => {
    beforeEach(() => {
      global.fetch.mockImplementation(
        (_, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason));
          })
      );
    });

    it("stops the request when the caller cancels", async () => {
      const controller = new AbortController();

      const pending = api("/api/x", { signal: controller.signal }).catch(
        (error) => error
      );
      controller.abort();

      expect(await pending).toBeInstanceOf(ApiError);
      expect(global.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    });

    it("still gives up on a request that hangs", async () => {
      vi.useFakeTimers();

      const pending = api("/api/x", {
        signal: new AbortController().signal
      }).catch((error) => error);
      await vi.advanceTimersByTimeAsync(15000);
      const failure = await pending;
      vi.useRealTimers();

      expect(failure).toMatchObject({
        status: 0,
        message: "The server took too long to respond. Try again."
      });
    });
  });
});
