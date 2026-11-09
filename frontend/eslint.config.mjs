// ESLint flat config: Next.js core-web-vitals + TypeScript rules.
// `pnpm lint` runs in CI next to `tsc` and vitest.
import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

export default defineConfig([
  globalIgnores([".next/**", "out/**", "node_modules/**", ".playwright-mcp/**", "next-env.d.ts"]),
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Unused args prefixed with _ are intentional (handler signatures, destructuring)
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      // Baseline (2026-11): the codebase predates these rules. They stay visible as warnings so
      // new code can be held to them and the count ratcheted down; CI fails on errors only.
      "react-hooks/set-state-in-effect": "warn", // data loading via setState in effects is the house pattern
      "@typescript-eslint/no-explicit-any": "warn",
      "react/no-unescaped-entities": "warn",
    },
  },
  {
    // shadcn/ui generated primitives (e.g. the sidebar skeleton's Math.random width) are vendored as-is
    files: ["components/ui/**"],
    rules: { "react-hooks/purity": "warn" },
  },
])
