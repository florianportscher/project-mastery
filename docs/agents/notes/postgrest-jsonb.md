# jsonb filters with postgrest-js

Installed `@supabase/postgrest-js` 2.117.3 (`dist/index.mjs`, `contains`, line ~1736).

- **`contains` on a jsonb column takes JSON text.** An array value is sent as a Postgres array literal (`cs.{a,b}`), so objects become `{[object Object]}`. Pass `JSON.stringify(value)` instead; a string goes through as `cs.<text>`. For example, `.contains("meta", JSON.stringify({ kind: "x" }))` finds the rows whose jsonb column holds that object.
- **The fake.** `fakeSupabase`'s `contains` takes the same JSON text and applies jsonb `@>` rules; it throws on a non-string.
