import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const shared = {
  plugins: [react()],
  resolve: { tsconfigPaths: true },
};

// A file's first test pays for importing its modules, about 1.4s on the chat
// handler alone, and goes over 5s when the machine is busy.
const testTimeout = 15_000;

export default defineConfig({
  test: {
    // Unit tests run in Node; only component tests (*.test.tsx) get a DOM. A
    // .test.ts file that needs one says `// @vitest-environment jsdom`.
    projects: [
      {
        ...shared,
        test: {
          name: "node",
          environment: "node",
          testTimeout,
          include: [
            "src/**/*.test.ts",
            "tools/**/*.test.ts",
            "evals/**/*.test.ts",
            "eslint/**/*.test.mjs",
          ],
        },
      },
      {
        ...shared,
        test: {
          name: "jsdom",
          environment: "jsdom",
          setupFiles: ["./vitest.setup.ts"],
          testTimeout,
          include: ["src/**/*.test.tsx"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // The developer view is vibe-coded UI for the maintainer (#337).
      exclude: ["src/**/*.test.{ts,tsx}", "src/features/dev-inspector/**"],
    },
  },
});
