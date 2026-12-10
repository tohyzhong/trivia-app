import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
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
        lines: 55,
        functions: 70,
        branches: 80,
        statements: 55
      }
    }
  }
});
