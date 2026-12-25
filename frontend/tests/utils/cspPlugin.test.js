// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createConfig, cspPlugin } from "../../vite.config.js";

const html = "<html><head><title>t</title></head><body></body></html>";
const policyFor = (apiUrl) => {
  const out = cspPlugin(apiUrl).transformIndexHtml(html);
  const [meta] = out.tags;
  expect(meta.tag).toBe("meta");
  expect(meta.attrs["http-equiv"]).toBe("Content-Security-Policy");
  return Object.fromEntries(
    meta.attrs.content
      .split("; ")
      .map((d) => [d.split(" ")[0], d.split(" ").slice(1)])
  );
};

describe("production CSP meta tag", () => {
  it("is added to builds only, never to the dev server", () => {
    expect(cspPlugin("https://api.example.test").apply).toBe("build");
  });

  it("allows the API over https and wss in a production build", () => {
    const csp = policyFor("https://api.example.test");
    expect(csp["connect-src"]).toEqual([
      "'self'",
      "https://api.example.test",
      "wss://api.example.test"
    ]);
  });

  it("allows the local API over http and ws in a local build", () => {
    const csp = policyFor("http://localhost:8080");
    expect(csp["connect-src"]).toEqual([
      "'self'",
      "http://localhost:8080",
      "ws://localhost:8080"
    ]);
  });

  it.each([
    ["https://api.example.test", ["https://api.example.test"]],
    ["http://localhost:8080/", ["http://localhost:8080"]],
    [undefined, []]
  ])("lets pictures load from the API at %s", (apiUrl, origins) => {
    expect(policyFor(apiUrl)["img-src"]).toEqual([
      "'self'",
      "data:",
      "https:",
      ...origins
    ]);
  });

  it("allows scripts only from the app itself and forbids plugins, base rewrites and foreign form posts", () => {
    const csp = policyFor("https://api.example.test");
    expect(csp["script-src"]).toEqual(["'self'"]);
    expect(csp["default-src"]).toEqual(["'self'"]);
    expect(csp["object-src"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'none'"]);
    expect(csp["form-action"]).toEqual(["'self'"]);
  });

  it("falls back to same-origin when no API URL is configured", () => {
    expect(policyFor(undefined)["connect-src"]).toEqual(["'self'"]);
  });
});

describe("API origin read from a .env file", () => {
  const dirs = [];
  afterEach(() => {
    vi.unstubAllEnvs();
    dirs.splice(0).forEach((d) => rmSync(d, { recursive: true }));
  });

  // The deploy writes VITE_API_URL to .env and builds; nothing is set in the process environment.
  const connectSrc = (envFile) => {
    const dir = mkdtempSync(join(tmpdir(), "csp-env-"));
    dirs.push(dir);
    writeFileSync(join(dir, ".env"), envFile);
    const plugin = createConfig("production", dir)
      .plugins.flat()
      .find((p) => p?.name === "content-security-policy");
    const { content } = plugin.transformIndexHtml(html).tags[0].attrs;
    return content.match(/connect-src ([^;]*)/)[1].split(" ");
  };

  it("puts the API origin and its socket host in the policy", () => {
    vi.stubEnv("VITE_API_URL", undefined);
    expect(connectSrc("VITE_API_URL=https://api.example.test\n")).toEqual([
      "'self'",
      "https://api.example.test",
      "wss://api.example.test"
    ]);
  });

  it("lets a variable set on the command line win over the file", () => {
    vi.stubEnv("VITE_API_URL", "http://localhost:8080");
    expect(connectSrc("VITE_API_URL=https://api.example.test\n")).toEqual([
      "'self'",
      "http://localhost:8080",
      "ws://localhost:8080"
    ]);
  });
});
