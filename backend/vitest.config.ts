import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    hookTimeout: 60000,
    sequence: { shuffle: true },
    // the host is shared with other work
    maxWorkers: "50%",
    setupFiles: ["./tests/setup.js"]
  }
});
