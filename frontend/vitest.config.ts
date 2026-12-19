import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    // longer than the 5 s a test may wait for a screen (tests/setup.js)
    testTimeout: 15000,
    setupFiles: ["./tests/setup.js"],
    sequence: { shuffle: true },
    // the host is shared with other work
    maxWorkers: "50%",
    coverage: {
      provider: "v8",
      reporter: ["json-summary", "text"],
      include: ["src/**/*.{js,jsx,ts,tsx}"],
      exclude: ["src/**/*.d.ts"],
      thresholds: {
        lines: 96,
        functions: 95,
        branches: 95,
        statements: 96
      }
    }
  }
});
