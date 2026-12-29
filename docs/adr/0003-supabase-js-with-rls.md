# supabase-js with Row Level Security instead of an ORM

**Context.** An ORM such as Drizzle connects with a database role that bypasses Row Level Security, so access control would live in application code. supabase-js calls run as the signed-in user, so Postgres enforces it.

**Decision.** Access data through supabase-js with types generated from the schema. Write schema changes as SQL migrations with the Supabase CLI. Row Level Security policies are the security boundary for both tables and stored files.

**Consequences.** Every table needs policies, and tests cover them. Server-only code that must bypass policies uses the service role deliberately and in few places: today only background workflows, which also record AI spend, because a Student must not be able to write their own usage. The lint rule names the places. A new use, such as a route handler that streams an AI reply and records its cost, extends the rule and this line.
