import "server-only";
import { createClient } from "@/lib/supabase/server";
import { INSUFFICIENT_PRIVILEGE } from "@/lib/supabase/error-codes";

/**
 * Whether Postgres answers a query. A signed-out visitor may read no table,
 * so its refusal is an answer too.
 */
export async function isDatabaseUp(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").select("id").limit(1);
  return !error || error.code === INSUFFICIENT_PRIVILEGE;
}
