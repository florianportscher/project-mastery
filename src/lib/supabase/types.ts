import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type Supabase = SupabaseClient<Database>;

/**
 * Marks the admin (service role) client in its type, so a function that
 * writes for a Student without their session can demand it. Features may
 * import this file; only workflows may import `admin.ts`, which creates the
 * client (ADR 0003).
 */
declare const ADMIN_CLIENT: unique symbol;

/** The admin client: it bypasses Row Level Security, so callers scope data. */
export type AdminSupabase = Supabase & { readonly [ADMIN_CLIENT]: true };

export function markAdminClient(client: Supabase): AdminSupabase {
  return client as AdminSupabase;
}
