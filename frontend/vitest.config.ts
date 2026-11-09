import { defineConfig } from "vitest/config"
import path from "node:path"

// Unit tests for pure frontend logic (lib/, helpers exported from components). Component
// rendering is not covered here; tsc and `next build` guard the rest.
export default defineConfig({
  esbuild: { jsx: "automatic" }, // tsconfig uses "preserve" for Next; vitest needs real JSX output
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**"],
    globals: false,
  },
})
