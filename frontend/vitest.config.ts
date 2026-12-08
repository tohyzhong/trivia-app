import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.js"],
    sequence: { shuffle: true },
    // the host is shared with other work
    maxWorkers: "50%"
  }
});
