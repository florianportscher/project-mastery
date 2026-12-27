import { isDatabaseUp } from "@/features/auth/server";

/**
 * Whether the app reaches its database: 200 or 503. The keep-alive workflow
 * calls it, since the free Supabase project pauses after 7 days without a
 * query.
 */
export async function GET() {
  const up = await isDatabaseUp();
  return Response.json(
    { database: up ? "up" : "down" },
    { status: up ? 200 : 503 },
  );
}
