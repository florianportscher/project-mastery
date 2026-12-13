import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

// `pnpm -s agent up --standalone` builds this way, into its own folder: a
// standalone server ships only what tracing finds, as a Vercel function does.
const standalone = process.env.NEXT_STANDALONE === "1";

const nextConfig: NextConfig = {
  ...(standalone && {
    output: "standalone",
    distDir: ".next-standalone",
    outputFileTracingRoot: process.cwd(),
  }),
  reactCompiler: true,
  // Lets a browser on the host open `next dev` running in an OrbStack Linux
  // machine at <machine>.orb.local; Next.js otherwise blocks live reload
  // from any hostname but localhost. Development only.
  allowedDevOrigins: ["*.orb.local"],
  // Native bindings (.node files) load from node_modules at runtime; bundled,
  // they fail with "Cannot find native binding". Used to render PDF pages.
  // pdfjs-dist stays external so it reads its fonts from disk (see
  // src/features/ingestion/workflows/page-images.ts). mathjs stays external
  // so tracing ships its ESM files in node_modules, which the math runner's
  // own process imports (src/features/study/server/math-runner.ts).
  serverExternalPackages: ["@napi-rs/canvas", "pdfjs-dist", "mathjs"],
  outputFileTracingIncludes: {
    // Font and character map files are read at runtime, so tracing cannot
    // see them; without them a deployed function renders pages with no text.
    // mathjs's package.json brings the `node_modules/mathjs` link, which the
    // math runner's process resolves `mathjs` through: the server reaches
    // mathjs through a hashed link of its own, so tracing ships no plain one.
    "/.well-known/workflow/v1/flow": [
      "./node_modules/pdfjs-dist/standard_fonts/**",
      "./node_modules/pdfjs-dist/cmaps/**",
      "./node_modules/mathjs/package.json",
    ],
    "/api/chat": ["./node_modules/mathjs/package.json"],
  },
};

// Compiles "use workflow" / "use step" directives (Vercel Workflow).
export default withWorkflow(nextConfig);
