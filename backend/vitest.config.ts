import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

// The source list lives in jsconfig.json (the type check); a directory there means all its .js files.
const { include } = JSON.parse(
  readFileSync(new URL("./jsconfig.json", import.meta.url), "utf8")
);
const sources = include.map((entry) =>
  entry.endsWith(".js") ? entry : `${entry}/**/*.js`
);

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    hookTimeout: 60000,
    sequence: { shuffle: true },
    // the host is shared with other work
    maxWorkers: "50%",
    setupFiles: ["./tests/setup.js"],
    coverage: {
      provider: "v8",
      reporter: ["json-summary", "text"],
      include: sources,
      thresholds: {
        lines: 58,
        functions: 45,
        branches: 66,
        statements: 58
      }
    }
  }
});
