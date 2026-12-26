import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: { provider: "v8", include: ["lib/**/*.ts"], reporter: ["text"] },
  },
});
