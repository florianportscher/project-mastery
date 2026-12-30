# Traps in tests

- **`workflow/api` under jsdom** throws `Missing intrinsic getter: href`. `ingestion/server` loads it, so a module that a feature's `index.ts` reaches must not import `ingestion/server`, or every component test of that feature fails. Put such reads in a `server/` module that only `server.ts` exports.
- **The proxy matcher:** the bundled docs name `unstable_doesProxyMatch`, but `next/experimental/testing/server` exports only `unstable_doesMiddlewareMatch`, with the same arguments (`src/proxy.test.ts`). It needs the `node` environment.
- **Identical Supabase reads in one render** are answered once: Next dedupes equal GET requests across layout and page. A row created between them stays missing for the second read. Give one of them another `select`.
- **An e2e test that fails now and then** is a bug in the product, usually a race, until you have shown otherwise. Run it with `--repeat-each=5` and find what the page did in that window before changing the test.
- **`pnpm check` with timeouts on a busy machine** (several checkouts at once) is load: run the failed file alone.
- **The dev server says "Cannot find module '@vercel/turbopack/postcss'"** on every page although nothing about CSS changed: stale build output (seen once, after several `next build` and `next dev` runs in one checkout). A new `.next/dev` alone didn't help; stop the app and remove the whole `.next`.
