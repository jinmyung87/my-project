import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Unit tests for pure modules (src/lib/**). Tests must not import src/lib/data/cached.ts or market.ts
 * directly: they depend on the Next.js runtime (`next/cache`). Mock them with `vi.mock` when needed.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Tests never touch the network: data getters must fall back to the bundled snapshot.
    env: { MARKET_DATA_OFFLINE: "1", TZ: "UTC" },
  },
});
