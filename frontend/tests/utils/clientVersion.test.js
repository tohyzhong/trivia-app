import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isCurrentClient } from "../../../backend/utils/clientVersion.js";
import {
  CLIENT_PROTOCOL,
  OUTDATED_EVENT,
  sendClientVersion
} from "../../src/utils/clientVersion";

const API = `${import.meta.env.VITE_API_URL}/api`;

describe("the protocol this build speaks", () => {
  it("is one the server still accepts", () => {
    expect(isCurrentClient(CLIENT_PROTOCOL)).toBe(true);
  });
});

describe("sendClientVersion", () => {
  const realFetch = window.fetch;
  let nativeFetch;
  let outdated;

  beforeEach(() => {
    nativeFetch = vi.fn(async () => new Response("{}", { status: 200 }));
    window.fetch = nativeFetch;
    sendClientVersion();
    outdated = vi.fn();
    window.addEventListener(OUTDATED_EVENT, outdated);
  });

  afterEach(() => {
    window.removeEventListener(OUTDATED_EVENT, outdated);
    window.fetch = realFetch;
  });

  const sentHeaders = () => new Headers(nativeFetch.mock.calls[0][1].headers);

  it("adds the build's protocol to a call to the API and keeps the call's own headers", async () => {
    await fetch(`${API}/lobby/lock/abc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" }
    });

    expect(sentHeaders().get("X-Client-Version")).toBe(String(CLIENT_PROTOCOL));
    expect(sentHeaders().get("Content-Type")).toBe("application/json");
    expect(nativeFetch.mock.calls[0][1].method).toBe("POST");
  });

  it("leaves an API call outside the game routes as it was", async () => {
    await fetch(`${API}/auth/ping`);

    expect(nativeFetch).toHaveBeenCalledWith(`${API}/auth/ping`, undefined);
  });

  it("leaves a call to another origin as it was", async () => {
    await fetch("https://cdn.example.test/file.json");

    expect(nativeFetch).toHaveBeenCalledWith(
      "https://cdn.example.test/file.json",
      undefined
    );
  });

  it("raises the outdated event on a 426 and on nothing else", async () => {
    await fetch(`${API}/lobby/check`);
    expect(outdated).not.toHaveBeenCalled();

    nativeFetch.mockResolvedValueOnce(new Response("{}", { status: 426 }));
    const res = await fetch(`${API}/lobby/check`);

    expect(res.status).toBe(426);
    expect(outdated).toHaveBeenCalledTimes(1);
  });
});
