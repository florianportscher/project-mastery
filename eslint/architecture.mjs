// Enforces the project structure in docs/ARCHITECTURE.md ("Project
// structure"): where files may live, which layers may import which, and where
// infrastructure packages may be used. Every message names the fix, because
// agents act on lint output directly.
import boundaries from "eslint-plugin-boundaries";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import checkFile from "eslint-plugin-check-file";
import importX from "eslint-plugin-import-x";
import project from "./plugin/index.mjs";

const DOCS = "See docs/ARCHITECTURE.md, Project structure.";

/**
 * Every source file must match one of these patterns. Adding a pattern is an
 * architecture change: update docs/ARCHITECTURE.md in the same PR.
 */
const ALLOWED_FILES = [
  // Routing only: Next.js special files. Code they need lives in features/.
  "src/app/**/{page,layout,template,loading,error,not-found,forbidden,unauthorized,default}.tsx",
  "src/app/{global-error,global-not-found}.tsx",
  "src/app/**/route.ts",
  "src/app/**/{icon,apple-icon,opengraph-image,twitter-image}.tsx",
  "src/app/{sitemap,robots,manifest}.ts",
  // One folder per product capability, with a fixed inner layout.
  "src/features/*/{index,server,schemas,types}.ts",
  "src/features/*/components/**/*.tsx",
  "src/features/*/hooks/use-*.ts",
  "src/features/*/{server,ai,workflows,domain}/**/*.ts",
  // Shared code without domain knowledge.
  "src/components/**/*.tsx",
  "src/hooks/use-*.ts",
  "src/lib/**/*.ts",
  // Next.js root files.
  "src/{proxy,instrumentation,instrumentation-client}.ts",
  // Smoke checks of feature paths (`pnpm smoke`), gold materials and the
  // Langfuse scripts.
  "evals/*.ts",
  "evals/smoke/*.ts",
  // CLI that lets coding agents drive the running app (ADR 0015).
  "tools/agent/*.ts",
  // Transcript digest for /retro.
  "tools/retro/*.ts",
  // Areas, numbers and ledger of /garden.
  "tools/garden/*.ts",
  // Allowlist of document files and its hooks (leak guards for real Materials).
  "tools/leak-guard/*.ts",
  // Merge script that moves observations to to-test and fills the test run issue.
  "tools/test-run/*.ts",
  // Session runner of the shift: one Claude Code session per job.
  "tools/shift/*.ts",
];

/** Unit tests sit next to the file they test, under the same name. */
const TEST_FILES = "{src,tools,evals}/**/*.test.{ts,tsx}";

const ENV_FILES = ["src/**/env.ts", "src/**/*-env.ts"];

// Packages that only one place may use. Type-only imports are allowed
// everywhere, so code can name the types these packages return.
const RESTRICTED_PACKAGES = [
  {
    source: "@supabase/*",
    allowedIn: ["src/lib/supabase/**"],
    message:
      "Use the Supabase clients in @/lib/supabase (server.ts for requests, admin.ts for background jobs) instead of {{to.module.source}}. Type-only imports are fine.",
  },
  {
    source: "workflow{,/**}",
    allowedIn: ["src/features/*/workflows/**", "src/features/*/server/**"],
    message:
      "Durable workflows live in src/features/<feature>/workflows/ and start from the feature's server/ code; {{to.module.source}} is not allowed here.",
  },
  {
    source: "@ai-sdk/!(react)",
    allowedIn: ["src/lib/ai/**"],
    message:
      "Model providers are configured once in src/lib/ai/models.ts (docs/adr/0005-ai-sdk-through-gateway.md). Call models through `aiTask(...)` instead of importing {{to.module.source}}.",
  },
  {
    source: "@{langfuse,opentelemetry}/*",
    allowedIn: ["src/lib/tracing/**", "evals/**"],
    message:
      "Tracing is set up in src/lib/tracing; use `withTraceAttributes` and `flushTraces` from @/lib/tracing instead of {{to.module.source}}.",
  },
];

// Imports across folders use the `@/` alias, so moving a file never breaks
// another one and every import shows which layer it targets.
const ALIAS_IMPORTS = {
  regex: "^\\.\\./",
  message:
    "Import from another folder with the @/ alias (e.g. @/features/auth/schemas), not a ../ path.",
};

const RESTRICTED_SYNTAX = [
  // Public entry files list their exports, so the API stays deliberate.
  {
    selector: "ExportAllDeclaration",
    message:
      "List exports by name instead of `export *`, so a module's public API stays explicit.",
  },
  // A Postgres error code has a name, so a reader need not look up 23505.
  {
    selector:
      "BinaryExpression:has(MemberExpression[property.name='code']) > Literal[value=/^\\d{5}$/]",
    message:
      "Compare an error code with its name from @/lib/supabase/error-codes instead of a literal.",
  },
  {
    selector:
      "SwitchStatement[discriminant.property.name='code'] > SwitchCase > Literal.test[value=/^\\d{5}$/]",
    message:
      "Compare an error code with its name from @/lib/supabase/error-codes instead of a literal.",
  },
  {
    selector:
      "CallExpression[callee.property.name='includes'][arguments.0.property.name='code'] > MemberExpression.callee > ArrayExpression > Literal[value=/^\\d{5}$/]",
    message:
      "Compare an error code with its name from @/lib/supabase/error-codes instead of a literal.",
  },
  // An .in() filter's ids go in the query string, so one helper reads long
  // lists in slices.
  {
    selector:
      "CallExpression[callee.property.name='in'] > CallExpression[callee.property.name='slice']",
    message:
      "Read a long id list with inSlices (@/lib/supabase/in-slices) instead of slicing it for .in() by hand.",
  },
];

// A page range reads the same everywhere.
const PAGE_RANGE = {
  selector: "TemplateElement[value.raw=/^pp\\. /]",
  message:
    "Label a page range with pagesLabel (@/features/courses, or @/features/courses/server in server code) instead of writing it by hand.",
};

/** A path pattern matching files outside all the given patterns. */
const notIn = (patterns) =>
  patterns.length === 1 ? `!${patterns[0]}` : `!{${patterns.join(",")}}`;

/** Allow importing a feature only through its public entry files. */
const featureEntries = (entries) => ({
  element: { type: "feature", fileInternalPath: entries },
});

export const architecture = [
  {
    name: "project/architecture",
    files: ["src/**/*.{ts,tsx}", "evals/**/*.ts", "tools/**/*.ts"],
    plugins: { boundaries, project },
    settings: {
      "boundaries/include": ["src/**", "evals/**", "tools/**"],
      "boundaries/elements": [
        { type: "app", pattern: "src/app", partialMatch: false },
        {
          type: "feature",
          pattern: "src/features/*",
          capture: ["feature"],
          partialMatch: false,
        },
        { type: "components", pattern: "src/components", partialMatch: false },
        { type: "hooks", pattern: "src/hooks", partialMatch: false },
        { type: "lib", pattern: "src/lib", partialMatch: false },
        { type: "evals", pattern: "evals", partialMatch: false },
        // Development tooling: drives the app from outside, imports none of it.
        { type: "tools", pattern: "tools/*", partialMatch: false },
        // Root files such as proxy.ts and instrumentation.ts.
        { type: "root", pattern: "src", partialMatch: false },
      ],
      // Re-exports and dynamic imports are dependencies too.
      "boundaries/dependency-nodes": ["import", "export", "dynamic-import"],
      "boundaries/legacy-templates": false,
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          checkAllOrigins: true,
          message: `Code in {{from.element.types}} may not import this module ({{to.element.types}}). ${DOCS}`,
          policies: [
            // Packages and Node built-ins, narrowed by RESTRICTED_PACKAGES below.
            {
              allow: {
                to: [
                  { module: { origin: "external" } },
                  { module: { origin: "core" } },
                ],
              },
            },
            {
              from: { element: { type: "app" } },
              allow: {
                to: [
                  {
                    element: {
                      types: { anyOf: ["components", "hooks", "lib"] },
                    },
                  },
                  featureEntries("{index,server}.ts"),
                ],
              },
            },
            {
              from: { element: { type: "feature" } },
              allow: {
                to: [
                  {
                    element: {
                      types: { anyOf: ["components", "hooks", "lib"] },
                    },
                  },
                  featureEntries("{index,server}.ts"),
                ],
              },
            },
            {
              from: { element: { type: "components" } },
              allow: {
                to: { element: { types: { anyOf: ["hooks", "lib"] } } },
              },
            },
            {
              from: { element: { type: "hooks" } },
              allow: { to: { element: { type: "lib" } } },
            },
            {
              from: { element: { types: { anyOf: ["root", "evals"] } } },
              allow: {
                to: [{ element: { type: "lib" } }, featureEntries("server.ts")],
              },
            },
            // The gold commands check Materials against the leak guard's allowlist.
            {
              from: { element: { type: "evals" } },
              allow: {
                to: { file: { path: "tools/leak-guard/allowlist.ts" } },
              },
            },
            // Messages for the most likely mistakes, instead of the generic one.
            {
              from: { element: { types: { anyOf: ["app", "feature"] } } },
              disallow: {
                to: {
                  element: {
                    type: "feature",
                    fileInternalPath: "!{index,server}.ts",
                  },
                },
              },
              message: `Import another feature only through its public API: @/features/{{to.element.captured.feature}} (client-safe) or @/features/{{to.element.captured.feature}}/server (server-only). Export what you need from there. ${DOCS}`,
            },
            {
              from: {
                element: { types: { anyOf: ["components", "hooks", "lib"] } },
              },
              disallow: {
                to: { element: { types: { anyOf: ["app", "feature"] } } },
              },
              message: `Shared code in src/{{from.element.types}} must not depend on features or routes. Move this code into the feature that needs it, or pass the data in as props/arguments. ${DOCS}`,
            },
            {
              from: { element: { type: "app" } },
              disallow: {
                to: {
                  element: { type: "lib", fileInternalPath: "supabase/**" },
                },
              },
              message: `Routes read and write data through a feature's server code (the Data Access Layer), not through Supabase clients directly. ${DOCS}`,
            },
            // The service role bypasses Row Level Security (ADR 0003). Smoke
            // checks use it to set up and inspect a throwaway Student locally.
            {
              from: {
                file: {
                  path: notIn([
                    "src/features/*/workflows/**",
                    "evals/smoke{.ts,/**}",
                  ]),
                },
              },
              disallow: {
                to: {
                  element: {
                    type: "lib",
                    fileInternalPath: "supabase/admin.ts",
                  },
                },
              },
              message:
                "createAdminClient bypasses Row Level Security, so only background workflows (src/features/<feature>/workflows/) and smoke checks (evals/smoke/) may use it (docs/adr/0003-supabase-js-with-rls.md). Handle user requests with createClient from @/lib/supabase/server.",
            },
            ...RESTRICTED_PACKAGES.map(({ source, allowedIn, message }) => ({
              from: { file: { path: notIn(allowedIn) } },
              dependency: { kind: "value" },
              disallow: { to: { module: { origin: "external", source } } },
              message,
            })),
          ],
        },
      ],
      "project/file-structure": [
        "error",
        { allowed: [...ALLOWED_FILES, TEST_FILES], docs: DOCS },
      ],
    },
  },
  {
    name: "project/next-boundaries",
    files: ["src/**/*.{ts,tsx}"],
    plugins: { project, "check-file": checkFile, "import-x": importX },
    settings: {
      // Parse TypeScript dependencies too, or cycles through them go unseen.
      "import-x/extensions":
        importX.flatConfigs.typescript.settings["import-x/extensions"],
      "import-x/parsers":
        importX.flatConfigs.typescript.settings["import-x/parsers"],
      "import-x/resolver-next": [createTypeScriptImportResolver()],
    },
    rules: {
      "project/require-server-only": [
        "error",
        {
          files: ["src/features/*/server.ts", "src/features/*/server/**"],
        },
      ],
      "project/use-server-location": [
        "error",
        { allowed: ["src/features/*/server/actions.ts"] },
      ],
      "project/no-server-import-in-client": "error",
      "project/server-action-validation": [
        "error",
        { calls: ["parseActionInput"] },
      ],
      "check-file/filename-naming-convention": [
        "error",
        { "src/**/*.{ts,tsx}": "KEBAB_CASE" },
        { ignoreMiddleExtensions: true },
      ],
      "check-file/folder-naming-convention": [
        "error",
        {
          "src/app/**/": "NEXT_JS_APP_ROUTER_CASE",
          "src/!(app)/**/": "KEBAB_CASE",
        },
      ],
      "no-restricted-imports": ["error", { patterns: [ALIAS_IMPORTS] }],
      "no-restricted-syntax": ["error", ...RESTRICTED_SYNTAX, PAGE_RANGE],
      "import-x/no-cycle": ["error", { ignoreExternal: true }],
    },
  },
  {
    // Where pagesLabel is defined, the only file that writes a page range.
    name: "project/pages-label",
    files: ["src/features/courses/domain/course-paths.ts"],
    rules: { "no-restricted-syntax": ["error", ...RESTRICTED_SYNTAX] },
  },
  {
    // A Material's type shows as one icon everywhere, chosen in one place.
    // Other features show Materials through courses' components.
    name: "project/material-type-icon",
    files: ["src/features/courses/**/*.tsx"],
    ignores: ["src/features/courses/components/material-type-icon.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [ALIAS_IMPORTS],
          paths: [
            {
              name: "lucide-react",
              importNames: ["FileTextIcon", "ImageIcon"],
              message:
                "Show a Material's type with MaterialTypeIcon (@/features/courses/components/material-type-icon).",
            },
          ],
        },
      ],
    },
  },
  {
    // The auth forms run before sign-in, so only they skip the user check.
    name: "project/server-action-auth",
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/features/auth/server/actions.ts"],
    plugins: { project },
    rules: {
      "project/server-action-auth": [
        "error",
        { calls: ["getUser", "requireUser"] },
      ],
    },
  },
  {
    // Only the env modules read process.env, so every variable is validated
    // in one place and secrets stay out of feature code. Tests and
    // instrumentation.ts (which checks NEXT_RUNTIME before any module loads)
    // are exempt.
    name: "project/env",
    files: ["src/**/*.{ts,tsx}"],
    ignores: [...ENV_FILES, TEST_FILES, "src/instrumentation.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "Read environment variables through a validated env module (src/**/env.ts or src/**/*-env.ts) instead of process.env.",
        },
      ],
    },
  },
];
