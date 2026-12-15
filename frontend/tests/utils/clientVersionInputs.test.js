import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "http://api.example.test";

describe("sendClientVersion with a URL object", () => {
  const realFetch = window.fetch;
  let nativeFetch;
  let CLIENT_PROTOCOL;

  beforeEach(async () => {
    // The game-route prefix is read from the environment when the module loads.
    vi.stubEnv("VITE_API_URL", ORIGIN);
    vi.resetModules();
    const module = await import("../../src/utils/clientVersion");
    ({ CLIENT_PROTOCOL } = module);
    nativeFetch = vi.fn(async () => new Response("{}", { status: 200 }));
    window.fetch = nativeFetch;
    module.sendClientVersion();
  });

  afterEach(() => {
    window.fetch = realFetch;
    vi.unstubAllEnvs();
  });

  it("adds the build's protocol to a call to the game routes", async () => {
    await fetch(new URL(`${ORIGIN}/api/lobby/lock/abc`));

    const headers = new Headers(nativeFetch.mock.calls[0][1].headers);
    expect(headers.get("X-Client-Version")).toBe(String(CLIENT_PROTOCOL));
  });

  it("leaves a call to another route as it was", async () => {
    const url = new URL(`${ORIGIN}/api/auth/ping`);

    await fetch(url);

    expect(nativeFetch).toHaveBeenCalledWith(url, undefined);
  });
});
